import { OEmbedData, OpenGraphData, Provider } from "~/lib/types";
import * as cheerio from "cheerio";
import providers from "~/assets/oembed-providers.json";
import { logger } from "~/lib/logger";
import {
  InMemoryLruCache,
  type KeyValueCache,
} from "~/services/cache/key-value-cache";
import { safeFetch } from "./safe-fetch";

function normalizeUrl(
  relativeUrl: string | undefined,
  baseUrl: string,
): string | undefined {
  if (!relativeUrl || relativeUrl.startsWith("http")) return relativeUrl;
  const urlObj = new URL(baseUrl);
  if (relativeUrl.startsWith("//")) return urlObj.protocol + relativeUrl;
  if (relativeUrl.startsWith("/"))
    return `${urlObj.protocol}//${urlObj.host}${relativeUrl}`;
  return `${urlObj.protocol}//${urlObj.host}/${relativeUrl}`;
}

function extractGoogleDriveFileId(url: string): string | null {
  // Match various Google Drive URL formats
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/i,
    /[?&]id=([a-zA-Z0-9_-]+)/i,
    /\/folders\/([a-zA-Z0-9_-]+)/i,
    /\/d\/([a-zA-Z0-9_-]+)/i,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) return match[1];
  }

  return null;
}

export async function extractOpenGraphData(
  url: string,
): Promise<OpenGraphData> {
  try {
    const response = await fetch(url);
    if (!response.ok) return {};

    const html = await response.text();
    const $ = cheerio.load(html);

    const ogp: OpenGraphData = {
      title:
        $('meta[property="og:title"]').attr("content") || $("title").text(),
      description:
        $('meta[property="og:description"]').attr("content") ||
        $('meta[name="description"]').attr("content"),
      image: normalizeUrl($('meta[property="og:image"]').attr("content"), url),
      siteName: $('meta[property="og:site_name"]').attr("content"),
      url: $('meta[property="og:url"]').attr("content") || url,
      type: $('meta[property="og:type"]').attr("content"),
    };

    // Have to handle google drive separately
    // TODO: Make a special cases handler
    if (url.includes("drive.google.com")) {
      const fileId = extractGoogleDriveFileId(url);
      ogp.image = `https://lh3.googleusercontent.com/d/${fileId}?authuser=0`;
    }

    // Extract favicon
    ogp.favicon = normalizeUrl(
      $('link[rel="icon"]').attr("href") ||
        $('link[rel="shortcut icon"]').attr("href") ||
        $('link[rel="apple-touch-icon"]').attr("href"),
      url,
    );
    return ogp;
  } catch (error) {
    logger.warn({ err: error }, "OGP extraction failed");
    return {};
  }
}

export function matchUrlToProvider(
  url: string,
): { apiUrl: string; providerName: string } | null {
  for (const provider of providers as Provider[]) {
    for (const endpoint of provider.endpoints) {
      if (!endpoint.schemes) continue;

      for (const scheme of endpoint.schemes) {
        // Convert wildcard pattern to regex
        const pattern = scheme
          .replace(/\./g, "\\.")
          .replace(/\*/g, ".*")
          .replace(/\?/g, "\\?");

        const regex = new RegExp(`^${pattern}$`);

        if (regex.test(url)) {
          return {
            apiUrl: endpoint.url,
            providerName: provider.provider_name,
          };
        }
      }
    }
  }

  return null;
}

const X_STATUS_REGEX =
  /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+)\/status\/(\d+)/i;

const RECENT_DESIGN_REGEX =
  /^https?:\/\/(?:www\.)?recent\.design\/i\/([a-z0-9]+)(?:-[^/?#]*)?/i;

const RICH_MEDIA_CACHE_TTL_MS = 15 * 60 * 1000;
const RICH_MEDIA_CACHE_MAX_ENTRIES = 500;
const richMediaCache: KeyValueCache<OEmbedData | null> =
  new InMemoryLruCache<OEmbedData | null>({
    maxEntries: RICH_MEDIA_CACHE_MAX_ENTRIES,
    defaultTtlMs: RICH_MEDIA_CACHE_TTL_MS,
  });

interface VxTwitterMedia {
  type?: string;
  url?: string;
  thumbnail_url?: string;
}

interface VxTwitterResponse {
  text?: string;
  user_name?: string;
  media_extended?: VxTwitterMedia[];
}

function getCachedRichMedia(url: string): OEmbedData | null | undefined {
  return richMediaCache.get(url);
}

function setCachedRichMedia(url: string, data: OEmbedData | null) {
  richMediaCache.set(url, data);
}

async function getXMediaOembed(url: string): Promise<OEmbedData | null> {
  const cached = getCachedRichMedia(url);
  if (cached !== undefined) return cached;

  const match = url.match(X_STATUS_REGEX);
  if (!match) return null;

  const [, handle, tweetId] = match;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(
      `https://api.vxtwitter.com/${encodeURIComponent(handle!)}/status/${tweetId}`,
      { signal: controller.signal },
    );
    clearTimeout(timeout);
    if (!response.ok) return null;

    const data = (await response.json()) as VxTwitterResponse;
    const videoMedia = data.media_extended?.find(
      (m) => (m.type === "video" || m.type === "gif") && m.url,
    );
    if (videoMedia?.url) {
      const result: OEmbedData = {
        title: data.text,
        author_name: data.user_name,
        provider_name: "X",
        video_url: videoMedia.url,
        thumbnail_url: videoMedia.thumbnail_url,
        media_type: videoMedia.type === "gif" ? "gif" : "video",
      };
      setCachedRichMedia(url, result);
      return result;
    }
    setCachedRichMedia(url, null);
    return null;
  } catch (error) {
    logger.warn({ err: error, url }, "vxtwitter media lookup failed");
    return null;
  }
}

async function getRecentDesignOembed(url: string): Promise<OEmbedData | null> {
  const cached = getCachedRichMedia(url);
  if (cached !== undefined) return cached;

  const match = url.match(RECENT_DESIGN_REGEX);
  if (!match) return null;

  const itemId = match[1]!;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!response.ok) return null;

    const html = await response.text();

    // Extract video variants for the primary media slot (/items/<id>/0/<WxH>.mp4)
    const videoRegex = new RegExp(
      `https://cdn\\.recent\\.design/items/${itemId}/0/(\\d+)x(\\d+)\\.mp4`,
      "g",
    );
    const videos: Array<{ url: string; width: number }> = [];
    for (const m of html.matchAll(videoRegex)) {
      videos.push({ url: m[0], width: Number(m[1]) });
    }

    // Extract poster variants (/items/<id>/0/poster/<W>.webp)
    const posterRegex = new RegExp(
      `https://cdn\\.recent\\.design/items/${itemId}/0/poster/(\\d+)\\.webp`,
      "g",
    );
    const posters: Array<{ url: string; width: number }> = [];
    for (const m of html.matchAll(posterRegex)) {
      posters.push({ url: m[0], width: Number(m[1]) });
    }

    if (videos.length > 0) {
      videos.sort((a, b) => a.width - b.width);
      // Prefer a crisp ~960px-1440px variant for fast playback, else highest
      const preferredVideo =
        videos.find((v) => v.width >= 900 && v.width <= 1500) ??
        videos[videos.length - 1]!;
      posters.sort((a, b) => a.width - b.width);
      const preferredPoster =
        posters.find((p) => p.width >= 900) ?? posters[posters.length - 1];

      const result: OEmbedData = {
        provider_name: "Recent",
        video_url: preferredVideo.url,
        thumbnail_url: preferredPoster?.url,
        media_type: "video",
      };
      setCachedRichMedia(url, result);
      return result;
    }

    // Extract un-letterboxed primary image variants (/items/<id>/0/image/<hash>/<W>.webp)
    const imageRegex = new RegExp(
      `https://cdn\\.recent\\.design/items/${itemId}/0/image/[^/"\\\\<> ]+/(\\d+)\\.webp`,
      "g",
    );
    const images: Array<{ url: string; width: number }> = [];
    for (const m of html.matchAll(imageRegex)) {
      images.push({ url: m[0], width: Number(m[1]) });
    }

    if (images.length > 0) {
      images.sort((a, b) => a.width - b.width);
      const preferredImage =
        images.find((img) => img.width >= 720 && img.width <= 1280) ??
        images[images.length - 1]!;
      const result: OEmbedData = {
        provider_name: "Recent",
        thumbnail_url: preferredImage.url,
        media_type: "image",
      };
      setCachedRichMedia(url, result);
      return result;
    }

    setCachedRichMedia(url, null);
    return null;
  } catch (error) {
    logger.warn({ err: error, url }, "recent.design media lookup failed");
    return null;
  }
}

export async function getOembedData(url: string): Promise<OEmbedData | null> {
  // Handle X / Twitter video posts directly for clean native <video> playback
  if (X_STATUS_REGEX.test(url)) {
    const xMedia = await getXMediaOembed(url);
    if (xMedia) return xMedia;
  }

  // Handle recent.design items for native video & full-bleed un-letterboxed images
  if (RECENT_DESIGN_REGEX.test(url)) {
    const recentMedia = await getRecentDesignOembed(url);
    if (recentMedia) return recentMedia;
  }

  // Handle Google Drive separately, kinda ugly implementation, but works for now
  // TODO: Make a special cases handler
  if (url.includes("drive.google.com")) {
    const fileId = extractGoogleDriveFileId(url);
    if (fileId) {
      return {
        title: "Google Drive File",
        provider_name: "Google Drive",
        html: `<iframe src="https://drive.google.com/file/d/${fileId}/preview" width="640" height="720" allow="autoplay"></iframe>`,
        description: "Embedded Google Drive file",
      };
    }
  }
  const match = matchUrlToProvider(url);
  if (!match) return null;

  const oembedUrl = new URL(match.apiUrl);
  oembedUrl.searchParams.set("url", url);
  oembedUrl.searchParams.set("format", "json");
  const response = await fetch(oembedUrl.toString());
  if (!response.ok) return null;
  const data = await response.json();
  return data as OEmbedData;
}

export interface CanIframeOptions {
  fetchFn?: typeof safeFetch;
  timeoutMs?: number;
}

const IFRAME_CHECK_USER_AGENT =
  "Mozilla/5.0 (compatible; DexBot/1.0; +https://dex.app)";

/**
 * Checks whether `url` allows being embedded inside an `<iframe>` by probing
 * its headers via `safeFetch` (SSRF-guarded, manual redirect validation).
 */
export async function canIframeUrl(
  url: string,
  options: CanIframeOptions = {},
): Promise<boolean> {
  const fetchFn = options.fetchFn ?? safeFetch;
  const timeoutMs = options.timeoutMs ?? 5000;

  const fetchHeaders = async (method: "HEAD" | "GET"): Promise<Response> => {
    const response = await fetchFn(url, {
      method,
      timeoutMs,
      headers: {
        "User-Agent": IFRAME_CHECK_USER_AGENT,
      },
    });
    // Don't download body on GET fallback — headers are enough
    if (method === "GET") {
      void response.body?.cancel();
    }
    return response;
  };

  try {
    let response = await fetchHeaders("HEAD");
    if (!response.ok) {
      response = await fetchHeaders("GET");
    }
    if (!response.ok) {
      return false;
    }

    const xFrameOptions = response.headers
      .get("x-frame-options")
      ?.toLowerCase();
    if (
      xFrameOptions &&
      (xFrameOptions.includes("deny") ||
        xFrameOptions.includes("sameorigin") ||
        xFrameOptions.includes("allow-from"))
    ) {
      return false;
    }

    const csp = response.headers.get("content-security-policy");
    if (csp) {
      for (const match of csp.matchAll(/frame-ancestors\b([^;,]*)/gi)) {
        const directive = (match[1] ?? "").trim();
        if (directive !== "*") {
          return false;
        }
      }
    }

    return true;
  } catch (error) {
    logger.warn({ err: error }, "embed permission check failed");
    return false;
  }
}
