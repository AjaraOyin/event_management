import { readableTextOn } from "@/lib/brand";

/** HTML-escape untrusted text (org names, event titles, user names) for emails. */
export function esc(value: string | null | undefined) {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type EmailBrand = { orgName: string; color: string; logoUrl?: string | null };

/**
 * Shared, table-based email layout (renders in Gmail/Outlook) with the org's
 * branding. `bodyHtml` must already be escaped.
 */
export function emailLayout({
  brand,
  preheader,
  bodyHtml,
  cta,
  footer,
}: {
  brand: EmailBrand;
  preheader: string;
  bodyHtml: string;
  cta?: { label: string; url: string };
  footer: string;
}) {
  const fg = readableTextOn(brand.color);
  const header = brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.orgName)}" height="40" style="height:40px;border-radius:8px">`
    : `<span style="display:inline-block;font-size:18px;font-weight:700;color:#18181b">${esc(brand.orgName)}</span>`;
  const button = cta
    ? `<p style="margin:28px 0"><a href="${esc(cta.url)}" style="display:inline-block;background:${esc(brand.color)};color:${fg};text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600">${esc(cta.label)}</a></p>
       <p style="margin:0 0 8px;font-size:12px;color:#71717a;word-break:break-all">${esc(cta.url)}</p>`
    : "";

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="height:6px;background:${esc(brand.color)}"></td></tr>
<tr><td style="padding:28px 32px 8px">${header}</td></tr>
<tr><td style="padding:8px 32px 28px;font-size:15px;line-height:1.6">${bodyHtml}${button}</td></tr>
<tr><td style="padding:16px 32px;background:#fafafa;font-size:12px;color:#71717a">${esc(footer)}</td></tr>
</table></body></html>`;
}
