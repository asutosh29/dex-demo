import { describe, expect, it, vi } from "vitest";
import { canIframeUrl } from "./ogp";
import { SafeFetchError, type SafeFetchOptions } from "./safe-fetch";

describe("canIframeUrl", () => {
  it("returns true when HEAD responds 200 without framing restrictions", async () => {
    const fetchFn = vi.fn(
      async (_url: string, _opts?: SafeFetchOptions) =>
        new Response(null, { status: 200 }),
    );

    await expect(
      canIframeUrl("https://example.com/page", { fetchFn }),
    ).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      "https://example.com/page",
      expect.objectContaining({ method: "HEAD" }),
    );
  });

  it("falls back to GET and cancels the response body when HEAD returns 405", async () => {
    const cancel = vi.fn(async () => undefined);
    const getResponse = new Response("<html></html>", { status: 200 });
    Object.defineProperty(getResponse, "body", {
      value: { cancel },
    });

    const fetchFn = vi.fn(async (_url: string, opts?: SafeFetchOptions) => {
      if (opts?.method === "HEAD") {
        return new Response(null, { status: 405 });
      }
      return getResponse;
    });

    await expect(
      canIframeUrl("https://example.com/page", { fetchFn }),
    ).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn).toHaveBeenNthCalledWith(
      2,
      "https://example.com/page",
      expect.objectContaining({ method: "GET" }),
    );
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("returns false when both HEAD and GET return non-ok status", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 403 }));

    await expect(
      canIframeUrl("https://example.com/forbidden", { fetchFn }),
    ).resolves.toBe(false);
  });

  it.each(["DENY", "SAMEORIGIN", "sameorigin", "ALLOW-FROM https://a.com"])(
    "returns false when X-Frame-Options is %s",
    async (headerValue) => {
      const fetchFn = vi.fn(
        async () =>
          new Response(null, {
            status: 200,
            headers: { "x-frame-options": headerValue },
          }),
      );

      await expect(
        canIframeUrl("https://example.com", { fetchFn }),
      ).resolves.toBe(false);
    },
  );

  it("returns true when CSP frame-ancestors is *", async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(null, {
          status: 200,
          headers: {
            "content-security-policy": "default-src 'self'; frame-ancestors *",
          },
        }),
    );

    await expect(
      canIframeUrl("https://example.com", { fetchFn }),
    ).resolves.toBe(true);
  });

  it("returns false when single CSP frame-ancestors restricts framing", async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(null, {
          status: 200,
          headers: {
            "content-security-policy": "frame-ancestors 'self'",
          },
        }),
    );

    await expect(
      canIframeUrl("https://example.com", { fetchFn }),
    ).resolves.toBe(false);
  });

  it("returns false when multiple comma-joined CSP headers include a restrictive frame-ancestors", async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(null, {
          status: 200,
          headers: {
            "content-security-policy":
              "frame-ancestors *, frame-ancestors 'none'",
          },
        }),
    );

    await expect(
      canIframeUrl("https://example.com", { fetchFn }),
    ).resolves.toBe(false);
  });

  it("returns false when safeFetch rejects an SSRF target", async () => {
    const fetchFn = vi.fn(async () => {
      throw new SafeFetchError("Blocked private IP address: 169.254.169.254");
    });

    await expect(
      canIframeUrl("http://169.254.169.254/latest/meta-data/", { fetchFn }),
    ).resolves.toBe(false);
  });
});
