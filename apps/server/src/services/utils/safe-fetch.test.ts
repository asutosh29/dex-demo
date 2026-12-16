import { describe, expect, it, vi } from "vitest";
import {
  SafeFetchError,
  isPrivateIp,
  readResponseBytes,
  safeFetch,
} from "./safe-fetch";

describe("isPrivateIp", () => {
  it.each([
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.254",
    "0.0.0.0",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:10.0.0.5",
    "::ffff:a9fe:a9fe",
    "::ffff:7f00:1",
    new URL("http://[::ffff:169.254.169.254]/").hostname,
  ])("blocks private/internal IP %s", (ip) => {
    expect(isPrivateIp(ip)).toBe(true);
  });

  it.each([
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "172.32.0.1",
    "100.128.0.1",
    "2606:4700:4700::1111",
    "::ffff:8.8.8.8",
  ])("allows public IP %s", (ip) => {
    expect(isPrivateIp(ip)).toBe(false);
  });
});

describe("safeFetch", () => {
  const publicDns = vi.fn(async () => [
    { address: "93.184.216.34", family: 4 },
  ]);

  it("rejects non-http(s) schemes", async () => {
    const fetchImpl = vi.fn();
    await expect(
      safeFetch("file:///etc/passwd", { dnsLookup: publicDns, fetchImpl }),
    ).rejects.toBeInstanceOf(SafeFetchError);
    await expect(
      safeFetch("javascript:alert(1)", { dnsLookup: publicDns, fetchImpl }),
    ).rejects.toBeInstanceOf(SafeFetchError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects hosts resolving to loopback or cloud metadata IPs", async () => {
    const fetchImpl = vi.fn();
    const metadataDns = vi.fn(async () => [
      { address: "169.254.169.254", family: 4 },
    ]);
    await expect(
      safeFetch("https://evil.example/img.png", {
        dnsLookup: metadataDns,
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(SafeFetchError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects redirects that point to a private IP", async () => {
    const dnsLookup = vi.fn(async (host: string) => {
      if (host === "public.example") {
        return [{ address: "93.184.216.34", family: 4 }];
      }
      return [{ address: "127.0.0.1", family: 4 }];
    });
    const fetchImpl = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://internal.local/secret" },
        }),
    );

    await expect(
      safeFetch("https://public.example/start", { dnsLookup, fetchImpl }),
    ).rejects.toBeInstanceOf(SafeFetchError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://public.example/start",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("follows safe redirects up to maxRedirects and rejects excessive hops", async () => {
    let hop = 0;
    const fetchImpl = vi.fn(async () => {
      hop += 1;
      if (hop <= 2) {
        return new Response(null, {
          status: 302,
          headers: { location: `https://public.example/hop-${hop}` },
        });
      }
      return new Response("ok", { status: 200 });
    });

    const res = await safeFetch("https://public.example/start", {
      dnsLookup: publicDns,
      fetchImpl,
      maxRedirects: 3,
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");

    hop = 0;
    await expect(
      safeFetch("https://public.example/start", {
        dnsLookup: publicDns,
        fetchImpl,
        maxRedirects: 1,
      }),
    ).rejects.toBeInstanceOf(SafeFetchError);
  });

  it("enforces maxBytes in readResponseBytes via content-length and stream cap", async () => {
    const headerTooLarge = new Response("small", {
      headers: { "content-length": "2048" },
    });
    await expect(
      readResponseBytes(headerTooLarge, 1024),
    ).rejects.toBeInstanceOf(SafeFetchError);

    const streamTooLarge = new Response(new Uint8Array(2048));
    await expect(
      readResponseBytes(streamTooLarge, 1024),
    ).rejects.toBeInstanceOf(SafeFetchError);

    const okResponse = new Response(new Uint8Array([1, 2, 3, 4]));
    const bytes = await readResponseBytes(okResponse, 1024);
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
  });
});
