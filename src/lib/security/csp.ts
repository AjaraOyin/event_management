/**
 * Content-Security-Policy for every page (set per request in src/proxy.ts).
 *
 * Scripts: only ones carrying this request's nonce ('strict-dynamic' then
 * trusts what they load, e.g. the Turnstile script). An injected <script>
 * without the nonce won't run, which is the main protection against XSS.
 *
 * Styles: 'unsafe-inline' is required because React style={{...}} props
 * become style attributes, which a nonce can't cover. Injected CSS can't
 * execute code, so this is the usual, accepted trade-off.
 */
export function buildCsp({ nonce, supabaseUrl, dev }: { nonce: string; supabaseUrl: string; dev: boolean }) {
  const supabase = new URL(supabaseUrl);
  const realtime = `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`;
  const turnstile = "https://challenges.cloudflare.com";

  return [
    "default-src 'self'",
    // React uses eval() for better error stacks in development only
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // covers, logos and Google profile pictures; blob:/data: for upload previews and flyer exports
    `img-src 'self' data: blob: https: ${supabase.origin}`,
    "font-src 'self' data:",
    // browser → Supabase (storage uploads, Realtime counters) and the CAPTCHA
    `connect-src 'self' ${supabase.origin} ${realtime} ${turnstile}`,
    `frame-src ${turnstile}`,
    // the QR scanner decodes in a web worker
    "worker-src 'self' blob:",
    "media-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // nobody may put our pages in an iframe (clickjacking)
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** 128 random bits, base64: unguessable and fresh for every request. */
export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}
