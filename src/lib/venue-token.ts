import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Rotating venue QR (self check-in). The projector shows a token that changes
 * every 30 seconds:  token = "<window>.<HMAC(eventSecret, eventId|window)[:16]>"
 * A photo of the QR sent to someone at home stops working within minutes, yet
 * someone who scanned it at the door has time to fill in the form.
 */
export const WINDOW_SECONDS = 30;
/** How long a scanned token stays usable (10 windows = 5 minutes). */
export const MAX_AGE_WINDOWS = 10;

export const currentWindow = (now = Date.now()) => Math.floor(now / 1000 / WINDOW_SECONDS);

function mac(secret: Buffer | string, eventId: string, window: number) {
  return createHmac("sha256", secret).update(`${eventId}|${window}`).digest("base64url").slice(0, 16);
}

export function signVenueToken(secret: Buffer | string, eventId: string, window = currentWindow()) {
  return `${window}.${mac(secret, eventId, window)}`;
}

export type VenueTokenCheck = "ok" | "invalid" | "expired";

export function verifyVenueToken(secret: Buffer | string, eventId: string, token: string, now = Date.now()): VenueTokenCheck {
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{16})$/.exec(token ?? "");
  if (!m) return "invalid";
  const window = Number(m[1]);
  const expected = Buffer.from(mac(secret, eventId, window));
  const given = Buffer.from(m[2]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = currentWindow(now) - window;
  if (age < -1 || age > MAX_AGE_WINDOWS) return "expired"; // -1 tolerates a slightly fast clock
  return "ok";
}

/** Seconds until the projector should fetch the next token. */
export function secondsUntilNextWindow(now = Date.now()) {
  return WINDOW_SECONDS - (Math.floor(now / 1000) % WINDOW_SECONDS);
}
