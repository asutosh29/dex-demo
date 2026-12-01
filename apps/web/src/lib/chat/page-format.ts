/**
 * A fetched page's markdown split into blocks that can each be styled for
 * what they are, instead of dropping everything that isn't prose:
 *
 * - `markdown`: headings, prose, lists, tables (links made absolute)
 * - `links`: nav rows and link-only lines, shown as small link chips
 * - `images`: one or more images, sources resolved against the page
 * - `note`: chrome and short fragments, shown as one muted line
 *
 * Boilerplate (rights, privacy, subscribe, disclaimers) is collected into
 * `footer` to show as fine print at the end.
 */
export type PageLink = { text: string; href: string };
export type PageImage = { src: string; alt: string };

export type PageBlock =
  | { kind: "markdown"; text: string }
  | { kind: "links"; links: PageLink[] }
  | { kind: "images"; images: PageImage[] }
  | { kind: "note"; text: string };

export type FormattedPage = { blocks: PageBlock[]; footer: string[] };

const IMAGE = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
const LINK = /\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;

const BOILERPLATE =
  /views expressed|do not necessarily reflect|all rights reserved|©|cookies?\b|subscribe|newsletter|privacy policy|terms of (use|service)/i;
const CHROME_START = /^(skip to|menu|navigation|search|sign in|log in|cookie)/i;

/** An address made absolute against the page; null for in-page anchors and scripts. */
export function resolveUrl(href: string, base: string): string | null {
  if (href.startsWith("#") || /^javascript:/i.test(href)) return null;
  try {
    const url = new URL(href, base);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** The page's own top heading removed, when a header above already shows it. */
export function dropTitle(markdown: string, title: string | null): string {
  if (!title) return markdown;
  return markdown.replace(/^[\s\S]*?^#{1,2}\s+.*$\n?/m, (head) =>
    head.includes(title) ? head.replace(/^#{1,2}\s+.*$\n?/m, "") : head,
  );
}

/** Markdown down to plain text: link and image syntax, emphasis, code ticks. */
function plain(text: string): string {
  return text
    .replace(IMAGE, "")
    .replace(LINK, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`~]+/g, "")
    .replace(/^\s*(?:[-+>]|\d+\.)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Links in markdown made absolute; in-page anchors become plain text. */
function absolutize(markdown: string, base: string): string {
  // Whole links are set aside first, so what's left of links that were
  // split across lines (a stray "[" or "](url)") can be stripped safely.
  const links: string[] = [];
  const held = markdown.replace(LINK, (_whole, text: string, href: string) => {
    const url = resolveUrl(href, base);
    // A "link" wrapping several paragraphs (a whole card) can't render as
    // one link in markdown; keep its content and drop the link.
    if (!url || /\n\s*\n/.test(text)) return text;
    links.push(`[${text}](${url})`);
    return `\u0000${links.length - 1}\u0000`;
  });
  return held
    .replace(/\]\([^)\s]*\)/g, "")
    .replace(/\[(?=[^\]]*$)/gm, "")
    .replace(/\u0000(\d+)\u0000/g, (_m, i: string) => links[Number(i)]!);
}

export function formatPage(raw: string, pageUrl: string): FormattedPage {
  const blocks: PageBlock[] = [];
  const footer: string[] = [];
  let prose: string[] = [];

  const flushProse = () => {
    const text = prose
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (text)
      blocks.push({ kind: "markdown", text: absolutize(text, pageUrl) });
    prose = [];
  };
  const push = (block: PageBlock) => {
    flushProse();
    const last = blocks.at(-1);
    // Merge runs of the same kind into one strip.
    if (last?.kind === "links" && block.kind === "links") {
      last.links.push(...block.links);
    } else if (last?.kind === "images" && block.kind === "images") {
      last.images.push(...block.images);
    } else if (last?.kind === "note" && block.kind === "note") {
      last.text = `${last.text} · ${block.text}`;
    } else {
      blocks.push(block);
    }
  };

  // Links whose text runs over several lines are settled before splitting
  // into lines: a short wrapped link is joined onto one line; one wrapping
  // whole paragraphs (a card) is unwrapped into its content.
  const settled = raw.replace(LINK, (whole, text: string, href: string) => {
    if (!text.includes("\n")) return whole;
    if (/\n\s*\n/.test(text) || text.split("\n").length > 3) return text;
    return `[${text.replace(/\s*\n\s*/g, " ")}](${href})`;
  });

  for (const line of settled.split(/\r?\n/)) {
    // Images first, wherever they sit in the line.
    const images = [...line.matchAll(IMAGE)]
      .map(([, alt, src]) => ({
        alt: alt ?? "",
        src: resolveUrl(src!, pageUrl),
      }))
      .filter((img): img is PageImage => !!img.src);
    if (images.length) push({ kind: "images", images });
    const rest = line.replace(IMAGE, "").trimEnd();
    const text = plain(rest);

    if (!text) {
      if (!images.length) prose.push("");
      continue;
    }
    if (BOILERPLATE.test(text)) {
      footer.push(text);
      continue;
    }
    // Headings and table rows are content as they are.
    if (/^\s*(?:#{1,6}\s|\|)/.test(rest)) {
      prose.push(rest.trim());
      continue;
    }

    const links = [...rest.matchAll(LINK)];
    const isListItem = /^\s*(?:[-*+]|\d+\.)\s/.test(rest);
    const linkOnly = /^\s*(?:[-*+]|\d+\.)?\s*\[[^\]]*\]\([^)]*\)\s*$/.test(
      rest,
    );

    // A nav row, or a line that's just a link: chips.
    if (linkOnly || links.length >= 3) {
      const chips = links
        .map(([, t, href]) => ({
          text: plain(t ?? ""),
          href: resolveUrl(href!, pageUrl),
        }))
        .filter((l): l is PageLink => !!l.text && !!l.href);
      // Words outside the links, like "LIVE", become a label note.
      const outside = plain(rest.replace(LINK, " "));
      if (outside && !isListItem) push({ kind: "note", text: outside });
      if (chips.length) push({ kind: "links", links: chips });
      continue;
    }

    const words = text.split(" ").length;
    const letters = text.replace(/[^\p{L}]/gu, "").length;
    const fragment = !isListItem && (words < 4 || letters < text.length * 0.5);
    if (CHROME_START.test(text) || fragment) {
      push({ kind: "note", text });
      continue;
    }
    prose.push(rest);
  }
  flushProse();
  return { blocks, footer };
}
