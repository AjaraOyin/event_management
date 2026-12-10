import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed links for registrations (ticket, cancel, confirm, feedback).
 *
 *   token = base64url(registration uuid bytes) + "." + base64url(HMAC-SHA256(secret, purpose|id|version))[:22]
 *
 * Nothing secret is stored: the server can re-create any link from the
 * registration id, and bumping `registrations.token_version` revokes every
 * link issued before. Different purposes give different signatures, so a
 * ticket link can never be used as a cancel link.
 */
export type TokenPurpose = "ticket" | "cancel" | "confirm" | "feedback";

const MAC_LENGTH = 22; // 22 base64url chars = 132 bits

function uuidToB64(id: string) {
  return Buffer.from(id.replace(/-/g, ""), "hex").toString("base64url");
}

function b64ToUuid(b64: string) {
  const hex = Buffer.from(b64, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function mac(secret: string, purpose: TokenPurpose, id: string, version: number) {
  return createHmac("sha256", secret).update(`${purpose}|${id}|${version}`).digest("base64url").slice(0, MAC_LENGTH);
}

export function signToken(secret: string, purpose: TokenPurpose, reg: { id: string; token_version: number }) {
  return `${uuidToB64(reg.id)}.${mac(secret, purpose, reg.id, reg.token_version)}`;
}

/** Extracts the registration id without trusting it yet (the DB lookup gives the version). */
export function parseToken(token: string): { id: string; signature: string } | null {
  const m = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/.exec(token ?? "");
  if (!m) return null;
  const id = b64ToUuid(m[1]);
  return id ? { id, signature: m[2] } : null;
}

export function verifyToken(secret: string, purpose: TokenPurpose, signature: string, reg: { id: string; token_version: number }) {
  const expected = Buffer.from(mac(secret, purpose, reg.id, reg.token_version));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/**
 * Ticket QR codes encode the ticket page URL, so scanning one with a normal
 * phone camera opens the ticket; the check-in scanner extracts the token.
 */
export function extractTicketToken(scanned: string): string | null {
  const m = /([A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22})\s*$/.exec(scanned.trim());
  return m ? m[1] : null;
}

/** No 0/O, 1/I/L: readable when typed from a phone screen or a printout. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * Short code shown on the ticket ("K7Q2MX"), used for venue self check-in when
 * someone has no account: email + code. Derived like the links (HMAC), so it
 * isn't stored and changes when the registration is revoked.
 */
export function ticketCode(secret: string, reg: { id: string; token_version: number }) {
  const digest = createHmac("sha256", secret).update(`code|${reg.id}|${reg.token_version}`).digest();
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[digest[i] % CODE_ALPHABET.length];
  return code;
}

export function normalizeTicketCode(input: string) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}
