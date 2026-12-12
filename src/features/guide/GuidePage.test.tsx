import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { dictionaries } from "../../app/i18n";
import { GuidePage, GUIDE_SECTIONS } from "./GuidePage";

it.each(["en", "fr"] as const)(
  "lists every section in the table of contents (%s)",
  (locale) => {
    const t = dictionaries[locale];
    render(<GuidePage t={t} />);
    const toc = screen.getByRole("navigation", { name: t["guide.contents"] });
    for (const id of GUIDE_SECTIONS) {
      const title = t[`guide.${id}.title`];
      expect(within(toc).getByRole("link", { name: title })).toHaveAttribute(
        "href",
        `#guide-${id}`,
      );
      expect(
        screen.getByRole("heading", { level: 2, name: title }),
      ).toHaveAttribute("id", `guide-${id}`);
    }
  },
);

it("covers every feature and both explanations", () => {
  expect(GUIDE_SECTIONS).toEqual([
    "start",
    "convert",
    "ocr",
    "anonymize",
    "restore",
    "settings",
    "whyMarkdown",
    "whyAnonymize",
  ]);
});

it("turns dash and numbered blocks into lists", () => {
  render(<GuidePage t={dictionaries.en} />);
  const steps = document.querySelector("#guide-anonymize ~ ol");
  expect(steps).not.toBeNull();
  expect(document.querySelectorAll("section ul").length).toBeGreaterThan(0);
});

it.each(["en", "fr"] as const)(
  "states the legal limits plainly (%s)",
  (locale) => {
    const t = dictionaries[locale];
    render(<GuidePage t={t} />);
    expect(screen.getByText(t["guide.disclaimer"])).toBeVisible();
    // A restorable copy is pseudonymised, not anonymised: say it.
    expect(t["guide.whyAnonymize.body"]).toMatch(/pseudonym/i);
    expect(t["guide.whyAnonymize.body"]).toContain("CLOUD Act");
    expect(t["guide.whyAnonymize.body"]).toMatch(/4\(5\)/);
  },
);
