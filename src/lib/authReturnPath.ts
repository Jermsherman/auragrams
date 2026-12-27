// Safe post-auth return paths. One helper sanitizes, persists, and restores
// the destination so /auth, OAuth, email verification, and /onboarding cannot
// drop or rewrite it into a loop.

export const DEFAULT_POST_AUTH_PATH = "/create";
export const RETURN_PATH_KEY = "auragram_return_path";
export const AUTH_HOP_KEY = "auragram_auth_hop";

const RETURN_PATH_TTL_MS = 72 * 60 * 60 * 1000;
const BLOCKED_PATHS = new Set(["/auth", "/onboarding"]);

type StoredReturnPath = {
  path: string;
  savedAt: number;
};

export type ReturnPathLocation = {
  pathname: string;
  searchStr?: string;
  hash?: string;
  href?: string;
};

export type SplitReturnPath = {
  to: string;
  search: Record<string, string>;
  hash?: string;
};

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

function decodeRepeatedly(value: string): string {
  let current = value;
  for (let i = 0; i < 3; i += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch {
      break;
    }
  }
  return current;
}

function pathnameOf(path: string): string {
  const q = path.indexOf("?");
  const h = path.indexOf("#");
  let end = path.length;
  if (q >= 0) end = Math.min(end, q);
  if (h >= 0) end = Math.min(end, h);
  const pathname = path.slice(0, end) || "/";
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

export function isBlockedReturnPath(path: string): boolean {
  const pathname = pathnameOf(path).toLowerCase();
  if (BLOCKED_PATHS.has(pathname)) return true;
  return pathname.startsWith("/auth/") || pathname.startsWith("/onboarding/");
}

function looksExternalOrUnsafe(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("http://") ||
    lower.startsWith("https://") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("blob:")
  ) {
    return true;
  }
  if (trimmed.startsWith("//") || trimmed.startsWith("\\\\") || trimmed.includes("\\")) return true;
  if (trimmed.includes("://")) return true;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return true;
  if (!trimmed.startsWith("/")) return true;
  return false;
}

/**
 * Accept only same-origin relative paths. Query and hash are preserved.
 * `/auth`, `/onboarding`, and external targets fall back instead of looping.
 */
export function sanitizeReturnPath(
  raw: unknown,
  fallback: string = DEFAULT_POST_AUTH_PATH,
): string {
  if (typeof raw !== "string") return fallback;
  const decoded = decodeRepeatedly(raw.trim());
  if (looksExternalOrUnsafe(decoded) || looksExternalOrUnsafe(raw.trim())) return fallback;
  if (isBlockedReturnPath(decoded)) return fallback;

  try {
    const url = new URL(decoded, "https://auragram.invalid");
    if (url.origin !== "https://auragram.invalid") return fallback;
    if (url.username || url.password) return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (looksExternalOrUnsafe(path) || isBlockedReturnPath(path)) return fallback;
    return path;
  } catch {
    return fallback;
  }
}

export function locationToReturnPath(loc: ReturnPathLocation): string {
  const pathname = loc.pathname || "/";
  let search = "";
  if (typeof loc.searchStr === "string" && loc.searchStr) {
    search = loc.searchStr.startsWith("?") ? loc.searchStr : `?${loc.searchStr}`;
  }
  let hash = "";
  if (typeof loc.hash === "string" && loc.hash) {
    hash = loc.hash.startsWith("#") ? loc.hash : `#${loc.hash}`;
  }
  return `${pathname}${search}${hash}`;
}

export function persistReturnPath(path: unknown): string | null {
  const safe = sanitizeReturnPath(path, "");
  if (!safe) return null;
  if (!canUseStorage()) return safe;
  const stored: StoredReturnPath = { path: safe, savedAt: Date.now() };
  try {
    localStorage.setItem(RETURN_PATH_KEY, JSON.stringify(stored));
  } catch {
    /* noop */
  }
  return safe;
}

export function readPersistedReturnPath(): string | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(RETURN_PATH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredReturnPath;
    if (!parsed?.path || !parsed.savedAt || Date.now() - parsed.savedAt > RETURN_PATH_TTL_MS) {
      localStorage.removeItem(RETURN_PATH_KEY);
      return null;
    }
    const safe = sanitizeReturnPath(parsed.path, "");
    return safe || null;
  } catch {
    return null;
  }
}

export function clearPersistedReturnPath() {
  if (!canUseStorage()) return;
  try {
    localStorage.removeItem(RETURN_PATH_KEY);
  } catch {
    /* noop */
  }
}

export function markAuthHop() {
  if (!canUseStorage()) return;
  try {
    sessionStorage.setItem(AUTH_HOP_KEY, "1");
    localStorage.setItem(AUTH_HOP_KEY, String(Date.now()));
  } catch {
    /* noop */
  }
}

export function hasAuthHop(): boolean {
  if (!canUseStorage()) return false;
  try {
    if (sessionStorage.getItem(AUTH_HOP_KEY) === "1") return true;
    const raw = localStorage.getItem(AUTH_HOP_KEY);
    if (!raw) return false;
    const savedAt = Number(raw);
    if (!savedAt || Date.now() - savedAt > RETURN_PATH_TTL_MS) {
      localStorage.removeItem(AUTH_HOP_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function clearAuthHop() {
  if (!canUseStorage()) return;
  try {
    sessionStorage.removeItem(AUTH_HOP_KEY);
    localStorage.removeItem(AUTH_HOP_KEY);
  } catch {
    /* noop */
  }
}

export function cancelAuthHop() {
  clearAuthHop();
  clearPersistedReturnPath();
}

/**
 * Prefer a sanitized search redirect, then a persisted hop destination.
 * Never returns `/auth` or `/onboarding`.
 */
export function resolveReturnPath(searchRedirect?: unknown, fallback: string = DEFAULT_POST_AUTH_PATH): string {
  const fromSearch = sanitizeReturnPath(searchRedirect, "");
  if (fromSearch) {
    persistReturnPath(fromSearch);
    return fromSearch;
  }
  if (hasAuthHop() || readPersistedReturnPath()) {
    const persisted = readPersistedReturnPath();
    if (persisted) return persisted;
  }
  return sanitizeReturnPath(fallback, DEFAULT_POST_AUTH_PATH);
}

export function captureAndPersistReturnPath(loc: ReturnPathLocation): string | null {
  const candidate = locationToReturnPath(loc);
  if (isBlockedReturnPath(candidate)) return readPersistedReturnPath();
  return persistReturnPath(candidate);
}

export function buildAuthSearch(
  returnPath: unknown,
  mode: "signin" | "signup" = "signin",
): { redirect: string; mode: "signin" | "signup" } {
  const redirect = sanitizeReturnPath(returnPath);
  persistReturnPath(redirect);
  markAuthHop();
  return { redirect, mode };
}

export function splitReturnPath(path: string): SplitReturnPath {
  const safe = sanitizeReturnPath(path);
  const url = new URL(safe, "https://auragram.invalid");
  const search: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    search[key] = value;
  });
  return {
    to: url.pathname,
    search,
    hash: url.hash ? url.hash.slice(1) : undefined,
  };
}

export function nextHopAfterSignIn(opts: {
  hasUsername: boolean;
  redirect?: unknown;
}): { kind: "onboarding"; redirect: string } | { kind: "destination"; path: string } {
  const path = resolveReturnPath(opts.redirect);
  if (!opts.hasUsername) return { kind: "onboarding", redirect: path };
  return { kind: "destination", path };
}

export function destinationAfterOnboarding(redirect?: unknown): string {
  return resolveReturnPath(redirect);
}

export function authUrlForProtectedPath(path: string, mode: "signin" | "signup" = "signin"): string {
  const search = buildAuthSearch(path, mode);
  const params = new URLSearchParams({ redirect: search.redirect, mode: search.mode });
  return `/auth?${params.toString()}`;
}
