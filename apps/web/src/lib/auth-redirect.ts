const RETURN_TO_STORAGE_KEY = "dex:auth-return-to";
const DEFAULT_POST_LOGIN_PATH = "/dashboard";
const DUMMY_ORIGIN = "https://dex.local";

function getDefaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Validates that a post-login redirect target is a safe same-origin relative path
 * (rejecting protocol-relative URLs, external origins, backslashes, and login loops).
 */
export function sanitizeReturnTo(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return null;
  }
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return null;
    }
  }
  try {
    const parsed = new URL(raw, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) {
      return null;
    }
    if (parsed.pathname === "/" || parsed.pathname === "/login") {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function saveReturnTo(
  raw: string,
  storage: Storage | null = getDefaultStorage(),
): void {
  const safe = sanitizeReturnTo(raw);
  if (!safe || !storage) return;
  try {
    storage.setItem(RETURN_TO_STORAGE_KEY, safe);
  } catch {
    // Ignore storage quota/privacy-mode errors.
  }
}

export function peekReturnTo(
  storage: Storage | null = getDefaultStorage(),
): string | null {
  if (!storage) return null;
  try {
    return sanitizeReturnTo(storage.getItem(RETURN_TO_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearReturnTo(
  storage: Storage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(RETURN_TO_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function resolvePostLoginDestination(
  queryParam: string | null | undefined,
  storage: Storage | null = getDefaultStorage(),
): string {
  return (
    sanitizeReturnTo(queryParam) ??
    peekReturnTo(storage) ??
    DEFAULT_POST_LOGIN_PATH
  );
}
