import { canIframeUrl, getOembedData } from "~/services/utils/ogp";
import { protectedProcedure, publicProcedure, router } from "../trpc";
import { z } from "zod";

export const ogpRouter = router({
  getOembed: publicProcedure
    .input(z.object({ url: z.url() }))
    .query(async ({ input }) => {
      const data = await getOembedData(input.url);
      return data;
    }),

  canIframe: protectedProcedure
    .input(z.object({ url: z.url() }))
    .query(async ({ input }): Promise<boolean> => {
      return canIframeUrl(input.url);
    }),
});
