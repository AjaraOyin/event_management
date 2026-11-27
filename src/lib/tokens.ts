import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Random, URL-safe secret (default 32 bytes = 256 bits) for invite links.
 * Only its SHA-256 hash is stored, so a database leak doesn't leak working links.
 */
export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
