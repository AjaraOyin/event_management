/** RFC 2606 / 6761 reserved names: never deliverable, used by seed data and tests. */
const RESERVED_TLDS = [".test", ".example", ".invalid", ".localhost"];
const RESERVED_DOMAINS = ["example.com", "example.org", "example.net"];

export function isReservedEmail(email: string) {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return RESERVED_TLDS.some((t) => domain.endsWith(t)) || RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}
