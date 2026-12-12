import type { en } from "../../app/locales/en";

export const GUIDE_SECTIONS = [
  "start",
  "convert",
  "ocr",
  "anonymize",
  "restore",
  "settings",
  "whyMarkdown",
  "whyAnonymize",
] as const;

// A section body is plain text: blocks are separated by a blank line, "### "
// starts a subheading, and lines starting with "- " or "1. " form a list.
function Body({ text }: { text: string }) {
  return text.split("\n\n").map((block, index) => {
    const lines = block.split("\n");
    if (block.startsWith("### ")) return <h3 key={index}>{block.slice(4)}</h3>;
    if (lines.every((line) => line.startsWith("- ")))
      return (
        <ul key={index}>
          {lines.map((line) => (
            <li key={line}>{line.slice(2)}</li>
          ))}
        </ul>
      );
    if (lines.every((line) => /^\d+\. /.test(line)))
      return (
        <ol key={index}>
          {lines.map((line) => (
            <li key={line}>{line.replace(/^\d+\. /, "")}</li>
          ))}
        </ol>
      );
    return <p key={index}>{block}</p>;
  });
}

export function GuidePage({ t }: { t: typeof en }) {
  return (
    <div className="guide">
      <nav aria-label={t["guide.contents"]} className="guide-contents">
        <h2>{t["guide.contents"]}</h2>
        <ol>
          {GUIDE_SECTIONS.map((id) => (
            <li key={id}>
              <a href={`#guide-${id}`}>{t[`guide.${id}.title`]}</a>
            </li>
          ))}
        </ol>
      </nav>
      {GUIDE_SECTIONS.map((id) => (
        <section key={id} aria-labelledby={`guide-${id}`}>
          <h2 id={`guide-${id}`}>{t[`guide.${id}.title`]}</h2>
          <Body text={t[`guide.${id}.body`]} />
          {id === "whyAnonymize" && (
            <p className="guide-note">{t["guide.disclaimer"]}</p>
          )}
        </section>
      ))}
    </div>
  );
}
