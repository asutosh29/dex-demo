/**
 * A fetched web page (markdown-ish text from the web-fetch tool) turned
 * into something readable in a tool panel: its title and the first real
 * paragraph, with links, images, emphasis and site chrome stripped out.
 */
export type PageSummary = { title: string | null; excerpt: string | null };

/** Markdown down to plain text: link and image syntax, emphasis, code ticks. */
function plain(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links → their text
    .replace(/<[^>]+>/g, "") // stray html
    .replace(/[*_`~]+/g, "") // emphasis, code
    .replace(/^\s*(?:[-+>]|\d+\.)\s+/, "") // list or quote marker
    .replace(/\s+/g, " ")
    .trim();
}

/** Lines that are navigation or chrome rather than content. */
function isChrome(raw: string, text: string): boolean {
  const links = raw.match(/\]\([^)]*\)/g)?.length ?? 0;
  if (links >= 3) return true; // a row of nav links
  if (/^(skip to|menu|navigation|search|sign in|log in|cookie)/i.test(text)) {
    return true;
  }
  const words = text.split(" ").length;
  const letters = text.replace(/[^\p{L}]/gu, "").length;
  return words < 8 || letters < text.length * 0.6;
}

/** Text every site carries that says nothing about the page. */
const BOILERPLATE =
  /views expressed|do not necessarily reflect|all rights reserved|cookies?\b|subscribe|newsletter|privacy policy|terms of (use|service)/i;

export function summarizePage(raw: string): PageSummary {
  const lines = raw.split(/\r?\n/);

  const heading = lines.find((l) => /^#{1,2}\s+\S/.test(l));
  const title = heading ? plain(heading.replace(/^#+\s+/, "")) || null : null;

  // Readable lines, in order; prefer real prose (a full sentence of 12+
  // words) over taglines, and fall back to the first readable line.
  const candidates = lines
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => ({ line, text: plain(line) }))
    .filter(
      ({ line, text }) =>
        text && !isChrome(line, text) && !BOILERPLATE.test(text),
    )
    .map(({ text }) => text);
  const prose = candidates.find(
    (text) => text.split(" ").length >= 12 && /[.!?]/.test(text),
  );

  return { title, excerpt: prose ?? candidates[0] ?? null };
}

/**
 * A fetched page's markdown with the site chrome taken out, for rendering:
 * keeps headings, prose and real list items (links stay links), drops nav
 * rows, images, link-only lines and boilerplate.
 */
export function cleanPageMarkdown(raw: string): string {
  const kept: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const withoutImages = line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trimEnd();
    const text = plain(withoutImages);
    if (!text) {
      if (kept.length && kept.at(-1) !== "") kept.push("");
      continue;
    }
    if (BOILERPLATE.test(text)) continue;
    // Headings and table rows are kept as they are.
    if (/^\s*(?:#{1,6}\s|\|)/.test(withoutImages)) {
      kept.push(withoutImages.trim());
      continue;
    }
    const isListItem = /^\s*(?:[-*+]|\d+\.)\s/.test(withoutImages);
    const linkOnly = /^\s*(?:[-*+]|\d+\.)?\s*\[[^\]]*\]\([^)]*\)\s*$/.test(
      withoutImages,
    );
    if (linkOnly) continue;
    if (
      isListItem ? text.split(" ").length < 3 : isChrome(withoutImages, text)
    ) {
      continue;
    }
    kept.push(withoutImages);
  }
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
