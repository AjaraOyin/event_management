/**
 * Only allow same-site relative paths as post-login redirect targets.
 * Blocks open redirects like "//evil.com", "https://evil.com" or "/\evil.com".
 */
export function safeNextPath(input: string | null | undefined, fallback = "/dashboard"): string {
  if (!input) return fallback;
  if (!input.startsWith("/") || input.startsWith("//") || input.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(input)) return fallback;
  return input;
}
