/**
 * Returns the page asked in a `redirect` parameter if it belongs to this app, otherwise the
 * dashboard. Without this check, a link could send a user to a fake site after sign-in.
 */
export function getSafeRedirect(target: string | null, origin: string): string {
  if (!target || !URL.canParse(target, origin)) return "/";
  const url = new URL(target, origin);
  return url.origin === origin ? `${url.pathname}${url.search}` : "/";
}
