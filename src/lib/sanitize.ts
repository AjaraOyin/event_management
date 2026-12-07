import sanitizeHtml from "sanitize-html";

/**
 * Event descriptions come from a rich-text editor, but we never trust the
 * client: everything is re-sanitized on the server before it is stored, and
 * only this small allowlist survives. Links always open safely in a new tab.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ["p", "br", "strong", "b", "em", "i", "u", "s", "a", "ul", "ol", "li", "h2", "h3", "blockquote", "code", "hr"],
  allowedAttributes: { a: ["href", "target", "rel"] },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowProtocolRelative: false,
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer nofollow" }),
    h1: "h2",
    b: "strong",
    i: "em",
  },
  exclusiveFilter: (frame) => frame.tag === "a" && !frame.attribs.href,
};

export function sanitizeDescription(html: string): string {
  const clean = sanitizeHtml(html ?? "", OPTIONS).trim();
  // An editor that was touched and emptied leaves "<p></p>"
  return clean.replace(/^(<p>\s*<\/p>)+$/, "");
}

/** Plain text for emails, .ics files, meta descriptions and AI prompts. */
export function htmlToText(html: string, maxLength?: number): string {
  const text = sanitizeHtml(
    (html ?? "").replace(/<\/(p|h2|h3|li|blockquote)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n"),
    { allowedTags: [], allowedAttributes: {} },
  )
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (maxLength && text.length > maxLength) return `${text.slice(0, maxLength - 1).trimEnd()}…`;
  return text;
}
