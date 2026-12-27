import { splitReturnPath, sanitizeReturnPath } from "./authReturnPath";

type NavigateLike = (opts: {
  to: string;
  search?: Record<string, string>;
  hash?: string;
  replace?: boolean;
}) => unknown;

/** Client-side navigation that keeps a sanitized path, query, and hash intact. */
export function navigateReturnPath(nav: NavigateLike, path: unknown, replace = false) {
  const split = splitReturnPath(sanitizeReturnPath(path));
  nav({
    to: split.to,
    search: Object.keys(split.search).length ? split.search : undefined,
    hash: split.hash,
    replace,
  });
}
