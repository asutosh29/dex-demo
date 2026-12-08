import { getOembedData } from "~/services/utils/ogp";
import { publicProcedure, router } from "../trpc";
import { z } from "zod";
import { logger } from "~/lib/logger";

export const ogpRouter = router({
  getOembed: publicProcedure
    .input(z.object({ url: z.url() }))
    .query(async ({ input }) => {
      const data = await getOembedData(input.url);
      return data;
    }),

  canIframe: publicProcedure
    .input(z.object({ url: z.url() }))
    .query(async ({ input }) => {
      const fetchHeaders = async (method: "HEAD" | "GET") => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const response = await fetch(input.url, {
            method,
            redirect: "follow",
            signal: controller.signal,
            headers: {
              "User-Agent":
                "Mozilla/5.0 (compatible; DexBot/1.0; +https://dex.app)",
            },
          });
          // Don't download body on GET fallback — headers are enough
          if (method === "GET") {
            void response.body?.cancel();
          }
          return response;
        } finally {
          clearTimeout(timeout);
        }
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
          const match = /frame-ancestors\s+([^;]+)/i.exec(csp);
          if (match) {
            const directive = match[1]!.trim();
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
    }),
});
