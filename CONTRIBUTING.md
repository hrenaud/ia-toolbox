# Contributing to IA Toolbox

IA Toolbox converts documents to Markdown entirely on the user's machine. That constraint shapes
every other rule in this document: if a change would send document contents to a remote service, it
does not belong here, however convenient it is.

- [Development setup](#development-setup)
- [Running the app](#running-the-app)
- [Testing](#testing)
- [Architecture boundaries](#architecture-boundaries)
- [Commits and pull requests](#commits-and-pull-requests)
- [GitHub configuration](#github-configuration)

## Development setup

### Prerequisites

| Tool                      | Version                  | Notes                                             |
| ------------------------- | ------------------------ | ------------------------------------------------- |
| Node.js                   | `^22.21.1` or `>=24.0.0` | Node 23 is excluded; locked deps do not accept it |
| pnpm                      | 12.4.2                   | Pinned via `packageManager` in `package.json`     |
| Rust                      | 1.70+                    | https://rustup.rs/                                |
| uv                        | recent                   | Manages the Python 3.11–3.13 worker environment   |
| Xcode Command Line Tools  | —                        | macOS only: `xcode-select --install`              |
| Visual Studio Build Tools | —                        | Windows only                                      |

macOS and Windows are the supported platforms. Linux is not a target.

### Install

```bash
pnpm install
uv sync --project python
```

`uv sync` installs the default dependency groups, which is everything the tests need. Packaging
additionally needs PyInstaller, which lives in the `build` group:

```bash
uv sync --project python --group build
```

You do not have to run that by hand — `scripts/build-local.mjs` passes `--group build` to `uv run`
itself, so `pnpm app:build` works from a plain checkout. The explicit command is only useful if you
want the tool on your PATH for debugging.

## Running the app

```bash
pnpm app:dev
```

This builds the Python worker, places it where Tauri expects the sidecar, and opens the Tauri
window. Two scripts are worth knowing separately:

| Script            | What it does                                                                 |
| ----------------- | ---------------------------------------------------------------------------- |
| `pnpm dev:worker` | Builds the worker with PyInstaller and installs the sidecar. No Tauri build. |
| `pnpm app:build`  | Same, then runs `pnpm tauri build` to produce a distributable bundle.        |

`pnpm app:build` is the full packaging path despite the name — it is `pnpm build:worker`, which
runs `scripts/build-local.mjs` end to end. Bundles land in:

- macOS: `src-tauri/target/release/bundle/macos/IA Toolbox.app`
- Windows: `src-tauri/target/release/bundle/msi/IA Toolbox*.msi`

Local builds never require release-signing secrets. If you find yourself needing one to build, that
is a bug.

## Testing

### Write the test first

This repository is test-driven. Create or update the test, watch it fail for the reason you expect,
then write the implementation. A test that passes before the fix exists is not evidence of anything
— the project has already shipped two rounds of tests that asserted nothing and masked broken
features.

Specifically, avoid these failure modes, all of which have happened here:

- **Restating the value under test.** A contrast test holding its own copies of the hex colours
  asserts arithmetic, not the stylesheet. `src/app/contrast.test.ts` reads the declared values out
  of the CSS for exactly this reason.
- **Tests that skip themselves.** A conversion test that catches `ImportError` and skips will go
  green on precisely the environment where the dependency is missing. Parametrise from the real
  catalog and fail if a declared format has no fixture.
- **Verifying only the easy case.** Checking `.csv` and stopping hid five formats whose readers were
  not installed at all.
- **Fixtures built from the same assumption as the code.** A hand-built binary fixture and the
  parser that reads it share one mental model, so both can be wrong together and still agree. The
  encryption detection was written against hand-built compound files, then checked against documents
  Word, Excel and PowerPoint actually saved — which is what revealed that "protected" has two
  unrelated meanings.

### Fixtures

Build fixtures programmatically inside the test module, as `test_conversion_e2e.py` does for all 16
declared formats. Keeping them in code makes them reviewable and keeps binaries out of the history.

`python/tests/fixtures/` is the one exception, and it is documented in its own README: no library in
the dependency closure can produce an encrypted Office document, so the only way to test against
what Office writes is to commit three such files. Do not grow this directory for a case a writer
could cover.

### Models are part of the environment, not of the test

The anonymization detection suite needs a spaCy model, and a model-dependent test that skips when
none is installed is worse than no test: it turns a never-executed code path into a green build.
So `fr_core_news_sm` and `en_core_web_sm` are pinned by URL in the `dev` dependency group and
hash-locked in `uv.lock`. `uv sync --locked` and a plain `uv run pytest` both install them, and
`python/tests/test_detection_models.py` **fails** rather than skips if one is missing or broken.

Do not replace this with `python -m spacy download`: that is an unpinned network fetch at test time,
and it would make two CI runs of the same commit test two different models.

The small models are the ones the suite asserts against, and only for plumbing — entity types,
offsets, overlap resolution. Recall is measured and recorded, never asserted: a recall threshold in
a test makes a model upgrade a red build. The model the app actually ships is a separate decision,
documented in the anonymization spec, and it is downloaded on the user's machine rather than frozen
into the worker binary — which is why these models are in a dependency group and not in
`dependencies`.

### The gate

Everything below must pass before you open a pull request. CI runs the same set on macOS and
Windows.

```bash
pnpm typecheck
pnpm test -- --run
pnpm lint
pnpm format:check
pnpm build
uv run --project python ruff check python/src python/tests
uv run --project python pytest -q
```

Rust is checked separately:

```bash
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

`cargo` needs the sidecar to exist, because `tauri.conf.json` declares it under `externalBin`. Run
`pnpm dev:worker` first, or create an empty placeholder at
`src-tauri/binaries/document-worker-$(rustc --print host-tuple)` (plus `.exe` on Windows) if you
only want a compile check.

### What the automated suite does not cover

Be honest about these in your pull request rather than implying broader coverage:

- The UI tests run under jsdom. Keyboard-only operation and screen-reader announcements on a real
  build still need a manual pass.
- Launching a packaged bundle and converting a document through the GUI — including confirming that
  no terminal window appears on Windows — is manual.
- One protocol test is Windows-only and skips on macOS.

## Architecture boundaries

The app has two parts:

- **Frontend:** React + TypeScript + Vite, with Tauri 2 for the native window and OS integration.
- **Worker:** Python (MarkItDown, Presidio), packaged as a one-file PyInstaller executable and
  bundled as a Tauri sidecar. The frontend talks to it over JSON lines on stdin/stdout (see
  [The worker protocol](#the-worker-protocol)).

### No remote services

Document contents must not leave the machine. This is not a preference; it is the product.

In practice the trap is transitive dependencies. MarkItDown is pinned with an explicit extras list:

```
markitdown[docx,pdf,pptx,xls,xlsx]==0.1.6
```

**Do not change this to `markitdown[all]`.** `[all]` pulls in `azure-ai-contentunderstanding`,
`azure-ai-documentintelligence` and `azure-identity` — remote document-understanding services —
along with audio and YouTube transcription that no supported format needs. If you add a format, add
the one extra it requires and verify the resulting dependency closure contains no cloud SDK.

`python/tests/test_dependency_closure.py` enforces this: it walks the installed distributions and
fails on any Azure, AWS, Google Cloud, model-provider or speech client. That check — not an
"offline" test run — is what makes processing local. A passing offline run would only prove that no
call happened on that run; an empty closure proves none can.

OpenDocument formats, including `.odt`, are deliberately unsupported. OCR and image description are
out of scope, and must not be added by calling out to a service.

### The worker protocol

The frontend talks to the packaged Python worker over JSON lines on stdin/stdout. Requests carry
`input_path` and `output_directory` as **top-level keys** — not nested under a `payload` object.
Nesting them yields an `invalid_path` error, which is an unhelpfully indirect symptom.

Two invariants protect this channel:

- **Output isolation.** `silence_process_output()` redirects file descriptors 1 and 2 to the null
  device (and calls `SetStdHandle` on Windows) _before_ any conversion library is imported.
  MarkItDown's ONNX Runtime dependency writes to native handles and would otherwise interleave
  bytes into the protocol stream. Never import a conversion library above that call.
- **`console=True` in `python/packaging/worker.spec` is correct.** A PyInstaller windowed binary has
  no stdio at all, which would break the protocol outright. Do not "fix" it. The guarantee that no
  console window appears comes from how Tauri spawns the sidecar on Windows, not from the spec.
- **A library that loads data by name must be collected by name.** PyInstaller follows imports; it
  does not follow `spacy.load("fr_core_news_sm")`, and presidio builds its recognizer registry by
  walking modules. A worker frozen without them starts, answers `list_anonymization_formats`, and
  dies on the first `analyze` with **no message at all** — output isolation has already taken stderr
  away, so the only symptom is exit code 2. `DETECTION_PACKAGES` in the spec is what prevents that,
  and `tests/test_packaging_spec.py` asserts it against `detection._MODELS` rather than against a
  second copy of the list. Changing the model the detector loads means changing both, and the test
  is what says so. The collected models cost about 30 MB of binary.

Output isolation makes a packaged worker silent when it breaks, so test the **binary**, not only the
source: `pnpm dev:worker`, then pipe a request into `src-tauri/binaries/document-worker-<triple>` and
check the exit code. A green pytest run proves nothing about what PyInstaller put in the bundle.

### Per-file errors must be specific and translated

Every failure the worker reports carries an `error_code`. The UI translates it through
`conversion.failure.<code>` in `src/app/locales/`, and `src/features/conversion/jobErrors.test.ts`
fails if a code listed in `WORKER_ERROR_CODES` has no French and English string. The worker's own
English `message` is only a fallback for a code the frontend does not know yet.

Resist widening `processing_failed`. Collapsing distinct causes into it is how five formats with
missing readers stayed invisible for a whole task cycle, and it is why a password-protected file
once told users to "check file and folder access" — advice that cannot help, since the file is
readable and the permissions are fine.

A password-protected DOCX/XLSX/PPTX is recognised from its bytes before conversion: MS-OFFCRYPTO
stores the package inside an OLE2 compound file holding an `EncryptedPackage` stream, so the file is
not the ZIP archive its extension promises. The suite's fixtures are hand-built, because no
installed library can produce an encrypted document, but the path is also checked against real files
saved by Word, Excel and PowerPoint in `test_conversion_encrypted_real.py`. In those files
the marker sat near the start (offset 1152, and 8320 in a 643 KB deck), so the head window is what
matches in practice; the tail window covers the layout the format permits but Office does not
produce.

Two boundaries matter here:

- **Encryption is not the same as an editing lock.** Excel's "protect workbook structure" and Word's
  "restrict editing" leave an ordinary ZIP whose content is in the clear; `xl/workbook.xml` simply
  gains a `<workbookProtection … lockStructure="1"/>` element whose hash validates a password rather
  than decrypting anything. Such a file converts, and must keep converting — refusing a document we
  can read would block a legitimate conversion. Only a password demanded _to open_ the file produces
  the compound-file wrapper.
- **`.xls` is excluded on purpose.** Excel 97-2003 is legitimately a compound file, so the magic
  proves nothing there and a protected legacy workbook still reports `processing_failed`.

### The anonymization adapter layer

`python/src/document_worker/anonymization/` is a second, independent format surface, reachable over
the protocol through `list_anonymization_formats`, `analyze` and `anonymize`. The adapters are
complete for two tiers, and three boundaries in them are easy to break by accident.

- **Its catalog is not the conversion catalog.** `anonymization/formats.py` lists only formats we can
  actually rewrite, and `anonymization_adapter()` returns `None` for everything else, `.pdf`
  included. Do not derive one catalog from the other to save a list: a format announced here and not
  implemented means a user hands over a file believing it was handled.
- **Offsets live inside one unit.** A unit is a CSV column, a JSON document, a DOCX part, a slide.
  Text is never concatenated across units, because an offset crossing a unit boundary cannot be
  mapped back to the fragment that stores it. `textmap.py` owns that mapping and knows nothing about
  XML; adapters own the XML and know nothing about offsets.
- **Some text is read, reported, and never written.** XLSX formula literals and sheet names
  (`rewritable=False`), tracked changes, and document properties. `DocumentAdapter.apply()` raises
  rather than writing an edit that targets them. Making one of these writable is a spec decision,
  not a bug fix — renaming a sheet turns every reference to it into `#REF!`.

**Syntax is not content, and a detector handed syntax gets the content wrong too.** Markdown was
first treated as plain text, on the argument that not parsing means not re-rendering. That was two
bugs. An email inside a fenced code block was offered for replacement although the README promises
code is not analyzed; and the markers themselves wrecked the sentences around them —
`**Lieu :** Nantes, salle Loire` yielded `salle` as a person, and a table row analyzed whole came
back with the closing pipe inside the span, so replacing a name deleted the cell boundary.
`_MarkdownAdapter` splits the file into the stretches that carry content and the stretches that
carry structure, keeps both in `payload`, and builds the `TextMap` over the first kind only. It
still does not parse into a tree and still does not re-render: a copy with no edits is byte-identical,
and that is the first test of the class. The same reasoning applies to any format added later —
exclude the syntax from what is analyzed rather than hoping the model ignores it.

**No detection may cross a line break.** The breaks in a unit's text are largely not the document's:
an adapter inserts one between a heading and the paragraph under it, or between two table cells, so
that the last word of one block cannot fuse with the first of the next. The small French model runs
names across that break anyway, and one replacement over such a span writes the pseudonym into the
first block and _empties_ the second — the heading disappears. `detection.line_spans()` cuts every
result at its line breaks and trims each piece, so both halves survive; truncating to the first line
instead would silently drop a real name.

Adapters emit **codes**, never sentences: notes (`markup_code_not_analyzed`,
`tracked_changes_not_rewritten`, `document_properties_not_rewritten`, `xlsx_shared_strings_reused`,
`xml_attributes_not_analyzed`) and errors (`unreadable_text`, `malformed_json`, `malformed_markup`,
`unsupported_package`). `pipeline.py` adds its own errors on top (`input_not_found`,
`unsupported_format`, `password_protected`, `invalid_output_directory`, `document_changed`,
`not_rewritable`, `invalid_request`, `write_failed`). The French and English strings belong in
`src/app/locales/`, under the same rule as the conversion error codes above.

### Anonymization is two round trips, and the worker remembers nothing between them

`analyze` reads a document and reports it; the user decides; `anonymize` takes back the subset they
kept and reads the document **a second time**. That second read is not waste — it is what catches a
document edited or replaced while the review screen was open, and it is why a kept detection carries
no text and no score. A request that could assert what a span contains could assert something the
document does not say, so `KeptDetection` carries offsets only and the text comes from the file.
Offsets that no longer fit yield `document_changed`, nothing is written, and a partial file is
removed.

The pipeline import must stay inside `process_request`. Loading the spaCy models writes to the real
stdout and stderr, so it has to happen after `silence_process_output()` has replaced those
descriptors — a module-level import puts model chatter on the protocol pipe.

Which formats are covered, which are refused, and why PDF, embedded images, DICOM, OpenDocument and
the legacy binary formats are not in the build is recorded in
`.superpowers/specs/2026-10-31-document-anonymization.md`. Tier C (raster images) is blocked on the
project's OCR decision, not scheduled: `presidio-image-redactor` needs Tesseract, a signed system
binary per platform.

OOXML fixtures in `python/tests/test_ooxml_adapters.py` are hand-built zips on purpose. A fixture
written by `python-pptx` would be too well-formed to exercise the case that actually matters — a
name split across three runs.

### The review screen is the consent step, not a progress screen

`src/features/anonymization/` renders the two round trips, and four of its rules are load-bearing.

- **Nothing is written before the explicit confirmation, and the selection starts empty.** A
  confirmation reached by a slip must replace nothing. The kept/total count is announced through the
  page's single `role="status"` region, so the empty start is stated rather than left to be noticed.
- **A detection the format cannot rewrite is shown and offered no checkbox.** Hiding it would remove
  the user's only sign that the name is in the file at all. `isSelectable()` in `review.ts` owns that
  decision, from the unit's `rewritable` flag.
- **Confidence is a word, never a shade.** `confidenceWord()` maps the score to
  `anonymization.confidence.*`. The same rule covers every state on the page: colour may group and
  space, it never carries the only copy of a meaning.
- **`anonymizedName()` in `review.ts` mirrors `_output_path` in the worker's `pipeline.py`**, so the
  confirmation names the file the worker will try to write. Its test asserts the `_SUFFIXES` literal
  out of the Python source; change one side and that test fails. The numbered collision suffix is
  deliberately not guessed client-side — only the worker sees the output folder, so the result
  reports the path actually written.

The page uses the **shared** sidecar client (`src/app/worker/sharedClient.ts`), the same one
conversion uses. A second process would load the detection models a second time.

`AppShell` owns that worker's lifetime, and no page may stop it. A page that killed the worker on
unmount would kill the process the next page is about to ask for — switching workflow then opened
with "could not load the formats". For the same reason `getClient()` caches the _starting_ promise,
not the started client, and `stopClient()` drops its reference before awaiting the kill: two callers
racing a spawn would otherwise get two processes, and a caller arriving during a stop would be
handed a worker already told to fail.

### Never overwrite user files

Output goes to the selected destination folder using the input file's base name with a `.md`
extension. If that path is taken, pick the next free numbered name (`report (2).md`). Never
overwrite an existing file, and never write to the source.

### Accessibility

Keyboard operation, visible focus, assistive-technology status announcements, and sufficient
contrast are requirements, not polish. No state may be communicated by colour alone.

Colour changes are guarded by `src/app/contrast.test.ts`, which parses `theme.css` and
`ConversionPage.css` and asserts WCAG 2.1 AA ratios: 4.5:1 for normal text, 3:1 for UI component
boundaries. Note that `font-weight: 600` does **not** make small text "large" — WCAG's threshold is
24px, or 18.66px when bold.

`ConversionPage.css` currently hardcodes 28 colours outside the theme system and has no dark-theme
override. Each pair sets `background` and `color` together, so nothing becomes illegible, but it is
a known wart. If you touch those rules, consider lifting them into `theme.css`.

## Commits and pull requests

Semantic commit messages, `<type>(<scope>): <subject>`:

`feat` · `fix` · `docs` · `refactor` · `perf` · `test` · `chore`

Pull request descriptions should say what changed and why, and link related issues. **Do not include
test scenarios in the description** — the tests are in the diff.

Keep changes minimal. No speculative abstractions, no configurability nobody asked for, no error
handling for impossible states.

## GitHub configuration

### Workflows

| File                            | Trigger              | What it does                                                                |
| ------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`      | PR to `main`, manual | Runs the quality gate and the Rust checks on macOS and Windows              |
| `.github/workflows/version.yml` | push to `main`       | Opens the version pull request, or pushes the release tag                   |
| `.github/workflows/release.yml` | `v*` tag; manual     | Builds the bundles, then publishes the GitHub Release once they all succeed |

CI runs two jobs per OS: `gate` (frontend + Python) and `rust` (fmt, clippy, test). Neither needs
secrets, so they run on pull requests from forks.

### Branch protection

On `main`, require a single status check: **`CI passed`**. It succeeds when the quality gate and
the Rust compile check pass on both platforms, and also when they are skipped on purpose, as on the
version pull request. Do not require the matrix checks themselves: a skipped matrix job reports under
its unexpanded name (`Quality gate (${{ matrix.os }})`), so the version pull request could never be
merged.

Settings → Rules → Rulesets → require status checks to pass. Also enable "Require
branches to be up to date before merging" so a green check reflects the merged state.

### Changesets

Versions are never bumped by hand. Every pull request that changes something a user can see,
install or run carries a changeset:

```bash
pnpm changeset
```

Pick the bump and describe the change for someone who will never read the diff — the text is copied
verbatim into `CHANGELOG.md`. A pull request with no user-visible effect needs no changeset. CI does
not enforce this, deliberately: a mandatory changeset on a test-only change produces an empty file
that says nothing.

The app is `"private": true`, which Changesets skips entirely by default. `.changeset/config.json`
sets `privatePackages` to `{ "version": true, "tag": true }`; without it `changeset version` would
report success and bump nothing — a silent failure, which is why
`scripts/release-config.test.mjs` asserts it.

One repository secret is required before any of this works: **`RELEASE_PR_TOKEN`**, a fine-grained
personal access token limited to this repository with **Contents: Read and write** and **Pull
requests: Read and write**. Create it in GitHub → Settings → Developer settings → Fine-grained
tokens, then add it under the repository's Settings → Secrets and variables → Actions. Without it
`version.yml` fails at checkout and no release can start. When the token expires, the same failure
appears: generate a new one and replace the secret.

`version.yml` pushes with this token rather than `GITHUB_TOKEN` because GitHub starts no workflow
run for anything `GITHUB_TOKEN` pushes or opens: the version pull request would never get the checks
`main` requires, and the release tag would never start `release.yml`.

### Cutting a release

Nothing to do by hand. Merging a changeset to `main` does not release:

1. `version.yml` sees the pending changeset and opens a **`chore(release): version packages`** pull
   request. It accumulates every changeset merged since the last release and shows the resulting
   `CHANGELOG.md`.
2. Merging that pull request bumps `package.json`, writes `CHANGELOG.md`, deletes the consumed
   changesets and pushes the `v<version>` tag.
3. The tag starts `release.yml`, which builds the bundles into a draft GitHub Release and
   publishes it once the macOS and Windows bundles succeed (Linux is best effort). If one fails, the
   release stays a draft: re-run the failed job and it publishes.

The version PR is the release gate: until it is merged, nothing ships.

The version pull request runs the same checks as any other, because it is pushed with
`RELEASE_PR_TOKEN`. If the release tag is on the remote but no build started, re-run `release.yml`
from Actions → Release → Run workflow with that tag.

#### Test builds (prereleases)

To try unreleased changes in signed bundles without shipping them, push a tag with a numeric
suffix (the MSI format accepts only a number there) from a commit whose `package.json` carries the
same version, for example `0.7.0-1` and `v0.7.0-1`. Keep that commit off `main` so that the pending
changesets and the version pull request are untouched:

```bash
git switch -c prerelease/v0.7.0-1 main
npm pkg set version=0.7.0-1
git commit -am "chore(release): 0.7.0-1 prerelease"
git tag v0.7.0-1 && git push origin v0.7.0-1
```

`release.yml` publishes it as a GitHub **prerelease**, never marked latest. Installed apps are not
offered it, because the updater reads `releases/latest`.

#### Where the version lives

`package.json` is the only file with a real version. `src-tauri/tauri.conf.json` sets
`"version": "../package.json"`, which Tauri resolves relative to `src-tauri/`, so the bundle always
matches the tag. `src-tauri/Cargo.toml` is pinned at `0.0.0`: Cargo demands a version, Tauri only
falls back to it when `tauri.conf.json` sets none, and `0.0.0` in a bundle is an obvious regression
rather than a plausible-looking wrong number.

`python/pyproject.toml` is **not** part of this. The worker is an internal package that users never
see a version for; keeping it in sync would be ceremony with no reader.

#### Targets

`release.yml` builds `aarch64-apple-darwin` (on `macos-latest`), `x86_64-apple-darwin` (on
`macos-15-intel`) and `x86_64-pc-windows-msvc`.

Each target needs a runner of its own architecture: PyInstaller cannot cross-compile, and
`scripts/build-local.mjs` names the sidecar after the **host** triple while Tauri looks it up by the
**build** target. A mismatch fails the bundle step.

`x86_64-unknown-linux-gnu` is also built, but as **best-effort only**. Linux is not a supported
platform — see the platform note at the top of this guide — and nobody tests it. The job carries
`continue-on-error`, so its bundle is attached when it builds and ignored when it does not; a broken
Linux job never withholds the macOS and Windows installers.

The publish job also uploads copies of the main installers under fixed names
(`IA-Toolbox-Mac-Apple.dmg`, `IA-Toolbox-Mac-Intel.dmg`, `IA-Toolbox-Windows.exe`,
`IA-Toolbox-Linux.AppImage`). The README's **Download** links point to
`releases/latest/download/<name>`, so they always give the latest version. The versioned files stay,
because the updater reads them. Prereleases get no copies.

### Action pinning

Third-party actions are pinned to a full commit SHA with the version in a trailing comment. A
mutable tag like `@v2` can be repointed by whoever controls the action's repository, and the release
job holds the Apple certificate and the updater private key — a compromised tag there is a secret
exfiltration. Let Dependabot or Renovate move the pins.

Actions under `actions/` are GitHub-owned and left on major tags.

### Secrets

Repository secrets are enough to build and sign. The release job also declares
`environment: release`, which GitHub creates on first use with no rules attached — it is a hook, not
a requirement.

Use it once more than one person can push: add required reviewers under Settings → Environments and
move the secrets there. The signing secrets are then only handed to a run someone approved, and no
other workflow can read them. On a single-maintainer repository that gate protects against nothing
that `main` write access doesn't already allow.

The Apple secrets are optional: without them the workflow produces unsigned macOS bundles. The two
`TAURI_SIGNING_*` secrets are **required** by `release.yml`, because it builds updater artifacts —
a fork without them must drop `--config src-tauri/tauri.release.conf.json` from its `args`. Local
builds (`pnpm app:build`) need none of them.

| Secret                                        | Purpose                                                    |
| --------------------------------------------- | ---------------------------------------------------------- |
| `APPLE_CERTIFICATE`                           | base64 of the Developer ID Application `.p12`              |
| `APPLE_CERTIFICATE_PASSWORD`                  | password for that `.p12`                                   |
| `APPLE_SIGNING_IDENTITY`                      | e.g. `Developer ID Application: Name (TEAMID)`             |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | notarization; `APPLE_PASSWORD` is an app-specific password |
| `TAURI_SIGNING_PRIVATE_KEY`                   | updater signing key, from `pnpm tauri signer generate`     |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`          | password for that key                                      |

`GITHUB_TOKEN` is provided by Actions; do not create it.

Windows packages are intentionally unsigned for now.

### Why the macOS bundle disables library validation

`src-tauri/Entitlements.plist` grants `com.apple.security.cs.disable-library-validation`, and the
app does not work on macOS without it.

Notarization requires the hardened runtime, and Tauri signs sidecars as executables, so the main
binary and the worker both get it. The worker is a PyInstaller _onefile_ binary: at startup it
unpacks `libpython3.12.dylib` and its other dependencies into a temporary directory and `dlopen`s
them from there. Those copies carry the signature PyInstaller gave them, not this team's, so library
validation refuses to map them — "mapping process and mapped file (non-platform) have different Team
IDs". The worker exits before reading its first request and the app reports only that it cannot load
the list of supported formats.

Nothing short of launching a signed bundle catches this: a local build has no hardened runtime, and
CI only checks that the bundle was produced. It shipped in 0.2.1.

The entitlement applies to the whole bundle, which is the real cost — the main binary also stops
checking who signed what it loads. Removing the need for it means dropping onefile packaging so the
libraries live inside the bundle and are signed with it.

### In-app updates

The app updates itself from GitHub Releases with `tauri-plugin-updater`. Settings → Updates shows
the installed version and a **Check for updates** button. `AppShell` also checks once at launch,
unless the user unticks **Check for updates when the app starts** (`ia-toolbox.checkUpdates`); a
found version shows a notice at the top of the window. That startup check fails silently, so offline
use shows nothing. Downloading never starts on its own: it waits for **Download and install**, and
the new version applies on **Restart now**. Local processing is never blocked by a failed check.

- `src-tauri/tauri.conf.json` → `plugins.updater` holds the **public** key and the endpoint
  `https://github.com/hrenaud/ia-toolbox/releases/latest/download/latest.json`. That URL only follows
  the latest **published** release, so a draft left behind by a failed bundle is never offered to
  users.
- `src-tauri/tauri.release.conf.json` turns on `bundle.createUpdaterArtifacts`. `release.yml` passes
  it with `--config`. It is kept out of the main config because producing updater artifacts needs
  `TAURI_SIGNING_PRIVATE_KEY`, and `tauri build` fails without it — local builds must not.
- tauri-action then uploads the `.sig` files and a `latest.json` that merges the platforms of every
  matrix job.
- Windows installs in `passive` mode: a progress window, no questions.

`scripts/release-config.test.mjs` and `scripts/tauri-capabilities.test.mjs` assert the endpoint,
the overlay and the `updater:default` / `process:allow-restart` permissions.

**Do not lose the private key.** Installed apps only accept updates signed by the key matching the
public key they shipped with. A new keypair means every existing user has to reinstall by hand. Keep
a backup of the key file and its password outside the repository; never commit either.

v0.3.0 and earlier shipped without the updater, so their users must install the next version
manually once.
