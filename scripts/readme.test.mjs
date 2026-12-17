/**
 * The README is for people who install the app; CONTRIBUTING is for people
 * who build it. Developer setup drifting back into the README would show
 * non-technical users terminal commands they never need.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(join(process.cwd(), path), "utf8");

describe("README audience", () => {
  it.each(["README.md", "README.fr.md"])(
    "keeps developer setup out of %s and points to CONTRIBUTING",
    (file) => {
      const readme = read(file);
      for (const devOnly of [
        "## Prerequisites",
        "## Getting Started",
        "pnpm ",
        "uv sync",
        "```bash",
      ]) {
        expect(readme).not.toContain(devOnly);
      }
      expect(readme).toContain("(CONTRIBUTING.md)");
    },
  );

  it("offers the README in French and English, each linking to the other", () => {
    const en = read("README.md");
    const fr = read("README.fr.md");
    expect(en).toContain("(README.fr.md)");
    expect(fr).toContain("(README.md)");
    const downloads = (text) =>
      text.match(/releases\/latest\/download\/[\w.-]+/g);
    expect(downloads(fr)).toEqual(downloads(en));
  });

  it("keeps the developer setup and architecture overview in CONTRIBUTING", () => {
    const contributing = read("CONTRIBUTING.md");
    for (const section of [
      "### Prerequisites",
      "pnpm install",
      "uv sync --project python",
      "JSON lines",
    ]) {
      expect(contributing).toContain(section);
    }
  });
});
