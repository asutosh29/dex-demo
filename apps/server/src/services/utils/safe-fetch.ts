import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class SafeFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeFetchError";
  }
}

export type DnsLookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<Array<{ address: string; family: number }>>;

export interface SafeFetchOptions extends Omit<RequestInit, "redirect"> {
  timeoutMs?: number;
  maxRedirects?: number;
  dnsLookup?: DnsLookupFn;
  fetchImpl?: typeof fetch;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((part) => Number(part));
  if (
    parts.length !== 4 ||
    parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  ) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a >= 224) return true; // multicast / reserved
  return false;
}

/** Returns true if an IPv4 or IPv6 address belongs to loopback, private, link-local, or reserved space. */
export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  const version = isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version === 6) {
    if (ip === "::1" || ip === "::") return true;
    const mappedDotted = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedDotted?.[1]) {
      return isPrivateIpv4(mappedDotted[1]);
    }
    // Node's URL parser normalizes [::ffff:169.254.169.254] to ::ffff:a9fe:a9fe.
    const mappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex?.[1] && mappedHex?.[2]) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateIpv4(ipv4);
    }
    // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(ip)) return true;
    if (ip.startsWith("ff")) return true;
    return false;
  }
  return true;
}

async function assertSafeUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SafeFetchError(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SafeFetchError(`Disallowed URL scheme: ${parsed.protocol}`);
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new SafeFetchError("URL is missing hostname");
  }

  if (isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new SafeFetchError(`Blocked private IP address: ${hostname}`);
    }
    return parsed;
  }

  const records = await dnsLookup(hostname, { all: true });
  if (records.length === 0) {
    throw new SafeFetchError(
      `DNS lookup returned no addresses for ${hostname}`,
    );
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new SafeFetchError(
        `Host ${hostname} resolved to blocked private IP ${record.address}`,
      );
    }
  }
  return parsed;
}

/**
 * SSRF-hardened fetch wrapper: enforces http(s) schemes, DNS-resolves and blocks
 * private/loopback/metadata IPs on initial URL and every redirect hop, and clears
 * its timeout in `finally`.
 */
export async function safeFetch(
  url: string,
  options: SafeFetchOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 7000,
    maxRedirects = 3,
    dnsLookup = lookup,
    fetchImpl = fetch,
    signal: callerSignal,
    ...init
  } = options;

  let currentUrl = url;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const validated = await assertSafeUrl(currentUrl, dnsLookup);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const signal = callerSignal
      ? AbortSignal.any([callerSignal, controller.signal])
      : controller.signal;

    let response: Response;
    try {
      response = await fetchImpl(validated.toString(), {
        ...init,
        redirect: "manual",
        signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      void response.body?.cancel();
      if (!location) {
        throw new SafeFetchError(
          `Redirect (${response.status}) missing Location header`,
        );
      }
      if (hop === maxRedirects) {
        throw new SafeFetchError(`Exceeded maxRedirects (${maxRedirects})`);
      }
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return response;
  }

  throw new SafeFetchError(`Exceeded maxRedirects (${maxRedirects})`);
}

/** Reads a Response body into a Uint8Array while enforcing a strict byte cap and timeout. */
export async function readResponseBytes(
  response: Response,
  maxBytes: number,
  timeoutMs = 7000,
): Promise<Uint8Array> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      void response.body?.cancel();
      throw new SafeFetchError(
        `Response content-length ${declared} exceeds limit ${maxBytes}`,
      );
    }
  }

  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void reader.cancel();
  }, timeoutMs);

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (timedOut) {
        throw new SafeFetchError(
          `Response body read timed out after ${timeoutMs}ms`,
        );
      }
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new SafeFetchError(
          `Response body exceeded limit of ${maxBytes} bytes`,
        );
      }
      chunks.push(value);
    }
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
