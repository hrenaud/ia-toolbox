/**
 * Invariants of the Changesets-driven release, checked on the files themselves.
 *
 * Two of the three ways this pipeline can break are silent. A version that
 * drifts still builds, and still produces an installer — one labelled with the
 * wrong version. A private package that Changesets is not told to version is
 * skipped without an error, so `changeset version` reports success and bumps
 * nothing. Neither shows up in a green build, which is why they are asserted
 * here rather than left to a release that nobody is watching closely.
 *
 * The workflow YAML is not parsed: no parser is installed, and adding one for
 * a test would widen the dependency closure this project keeps deliberately
 * narrow. Only a few key lines are checked; the rest is verified by an actual
 * run on GitHub Actions.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Vitest rewrites `import.meta.url`, so the repository root comes from the
// project root it already runs in rather than from this file's own location.
const repoRoot = process.cwd();

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

function readJson(relativePath) {
  return JSON.parse(read(relativePath));
}

describe("application version", () => {
  // Changesets only ever writes package.json. Before this pipeline existed the
  // repository carried three independent "0.1.0" strings, so a bump would have
  // left the bundled app reporting the previous version indefinitely.
  it("is single-sourced from package.json", () => {
    const tauriConfig = readJson("src-tauri/tauri.conf.json");

    expect(tauriConfig.version).toBe("../package.json");
  });

  it("is a concrete version in package.json", () => {
    const manifest = readJson("package.json");

    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  // Tauri falls back to Cargo.toml only when tauri.conf.json sets no version.
  // A literal version left in the manifest is therefore dead but misleading:
  // the next reader has no way to tell which of the two the bundle used.
  it("is not duplicated as a literal in the Tauri crate manifest", () => {
    const declared = read("src-tauri/Cargo.toml").match(
      /^version\s*=\s*"([^"]+)"/m,
    );

    expect(declared?.[1]).toBe("0.0.0");
  });
});

describe("changesets configuration", () => {
  // The app is `"private": true`, and by default Changesets neither versions
  // nor tags private packages. Left at the default the release PR would bump
  // nothing and no tag would ever be pushed, with no error anywhere.
  it("opts the private package in to versioning and tagging", () => {
    const config = readJson(".changeset/config.json");

    expect(config.privatePackages).toMatchObject({ version: true, tag: true });
  });

  // The release workflow triggers on `v*`. Changesets uses `v<version>` only
  // for a single-package repository; introducing a workspace would switch the
  // format to `<name>@<version>` and the trigger would stop matching.
  it("keeps the repository single-package so tags stay v-prefixed", () => {
    const manifest = readJson("package.json");

    expect(manifest.workspaces).toBeUndefined();
  });
});

describe("macOS signing entitlements", () => {
  // The worker is a PyInstaller onefile binary: it unpacks its own libraries
  // into a temporary directory and dlopens them at startup. Tauri signs it with
  // the hardened runtime, which notarization requires, and those unpacked
  // libraries carry the signature PyInstaller gave them rather than this team's.
  // Library validation then refuses to map them and the worker dies before it
  // reads a single request.
  //
  // Nothing catches this short of launching a signed bundle: an unsigned local
  // build has no hardened runtime, and CI only checks that the bundle was
  // produced. It shipped in v0.2.1, where every format the app offers failed to
  // load.
  it("grants the worker the library validation exemption it needs", () => {
    const tauriConfig = readJson("src-tauri/tauri.conf.json");
    const entitlementsPath = tauriConfig.bundle?.macOS?.entitlements;

    expect(entitlementsPath).toBeDefined();
    expect(read(join("src-tauri", entitlementsPath))).toContain(
      "com.apple.security.cs.disable-library-validation",
    );
  });
});

describe("in-app updates", () => {
  const tauriConfig = readJson("src-tauri/tauri.conf.json");
  const releaseConfig = readJson("src-tauri/tauri.release.conf.json");

  // The endpoint follows the latest *published* release only, so a draft is
  // never offered to users. The release workflow publishes it once every
  // required bundle is attached, so an incomplete release stays a draft.
  it("checks the latest published GitHub release", () => {
    expect(tauriConfig.plugins?.updater?.endpoints).toEqual([
      "https://github.com/hrenaud/ia-toolbox/releases/latest/download/latest.json",
    ]);
    expect(tauriConfig.plugins?.updater?.pubkey).toMatch(
      /^[A-Za-z0-9+/=]{40,}$/,
    );
  });

  it("publishes the release once the bundles are built", () => {
    const workflow = read(".github/workflows/release.yml");

    expect(workflow).toContain("needs: bundle");
    expect(workflow).toContain('gh release edit "$TAG" --draft=false --latest');
  });

  // A tag with a suffix (v0.7.0-1) is a test build. It is published as a
  // prerelease and never marked latest, so the updater, which reads
  // releases/latest, does not offer it to installed apps. The MSI bundle only
  // accepts a numeric suffix.
  it("gives each release installers under fixed names linked from the README", () => {
    const workflow = read(".github/workflows/release.yml");
    const readme = read("README.md");
    const names = [
      "IA-Toolbox-Mac-Apple.dmg",
      "IA-Toolbox-Mac-Intel.dmg",
      "IA-Toolbox-Windows.exe",
      "IA-Toolbox-Linux.AppImage",
    ];

    for (const name of names) {
      expect(workflow).toContain(name);
      expect(readme).toContain(
        `https://github.com/hrenaud/ia-toolbox/releases/latest/download/${name}`,
      );
    }
    expect(workflow).toContain("gh release upload \"$TAG\" IA-Toolbox-* --clobber");
  });

  it("publishes a suffixed tag as a prerelease that the updater ignores", () => {
    const workflow = read(".github/workflows/release.yml");

    expect(workflow).toContain(
      "prerelease: ${{ contains(inputs.tag || github.ref_name, '-') }}",
    );
    expect(workflow).toContain('if [[ "$TAG" == *-* ]]; then');
    expect(workflow).toContain(
      'gh release edit "$TAG" --draft=false --prerelease --latest=false',
    );
  });

  // Producing updater artifacts requires the private signing key, and the
  // build fails without it. Local builds must work without release secrets, so
  // only the release workflow turns this on, through an overlay config.
  it("creates signed updater artifacts in release builds only", () => {
    expect(tauriConfig.bundle.createUpdaterArtifacts).toBeUndefined();
    expect(releaseConfig.bundle.createUpdaterArtifacts).toBe(true);
    expect(read(".github/workflows/release.yml")).toContain(
      "--config src-tauri/tauri.release.conf.json",
    );
  });
});

describe("version pull request", () => {
  const versionWorkflow = read(".github/workflows/version.yml");

  // Pushes and pull requests made with GITHUB_TOKEN start no workflow run, so
  // a version PR opened with it never gets the checks `main` requires and
  // cannot be merged. A personal token makes its pushes behave like a human's.
  it("pushes with a token that starts the required checks", () => {
    expect(versionWorkflow).toContain("token: ${{ secrets.RELEASE_PR_TOKEN }}");
    expect(versionWorkflow).toContain(
      "github-token: ${{ secrets.RELEASE_PR_TOKEN }}",
    );
  });

  // With that token the release tag starts release.yml by itself. Calling it
  // from version.yml as well would build and upload every bundle twice.
  it("leaves the release build to the tag push", () => {
    expect(versionWorkflow).not.toContain("workflows/release.yml");
    expect(read(".github/workflows/release.yml")).not.toContain(
      "workflow_call",
    );
  });
});

describe("CI triggers", () => {
  const ci = read(".github/workflows/ci.yml");

  // `main` only accepts up-to-date pull requests that passed these checks, so
  // running them again on the merge push tests the same code twice.
  it("runs on pull requests only, not on pushes to main", () => {
    expect(ci).not.toMatch(/^\s*push:/m);
  });

  // The version PR only touches the changelog and version fields. A job
  // skipped by `if:` still satisfies the required checks; the release build
  // on the tag is the real test of that commit.
  it("skips the jobs on the version pull request", () => {
    const skip = "if: github.head_ref != 'changeset-release/main'";
    expect(ci.split(skip).length - 1).toBe(2);
  });
});
