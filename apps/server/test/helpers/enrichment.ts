/**
 * Offline stand-ins for item enrichment (page fetch, oEmbed, LLM tagging), so
 * item creation runs without network or model calls. Wire them up from a test
 * file with:
 *
 *   vi.mock("~/services/utils/ogp", async () => (await import("./helpers/enrichment")).ogpModule);
 *   vi.mock("~/services/utils/html-parser", async () => (await import("./helpers/enrichment")).htmlParserModule);
 *   vi.mock("~/services/agent/tag", async () => (await import("./helpers/enrichment")).tagModule);
 *
 * The title is the URL's last path segment with dashes turned into spaces,
 * so `https://example.com/quantum-gardening` is titled "quantum gardening".
 */
export function titleFor(url: string) {
  const slug = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
  return slug.replace(/-/g, " ");
}

export const ogpModule = {
  extractOpenGraphData: async (url: string) => ({
    title: titleFor(url),
    description: `About ${titleFor(url)}`,
  }),
  getOembedData: async () => null,
  matchUrlToProvider: () => null,
};

export const htmlParserModule = {
  parseHtmlContent: async (url: string) => ({ content: titleFor(url) }),
  fetchYouTubeContent: async () => null,
};

const tagger = {
  generate: async (content: string) => {
    const pageContent = content.split("Webpage content:\n").pop() ?? content;
    return {
      object: {
        title: pageContent,
        tldr: `Summary of ${pageContent}`,
        tags: ["test"],
      },
    };
  },
};

export const tagModule = {
  WebpageTaggerAgent: tagger,
  WebpageTaggerAgentWithTitle: tagger,
};
