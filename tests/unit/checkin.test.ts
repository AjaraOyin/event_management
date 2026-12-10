import { describe, expect, it } from "vitest";
import { normalizeTicketCode, ticketCode } from "@/lib/tickets";
import { currentWindow, MAX_AGE_WINDOWS, signVenueToken, verifyVenueToken, WINDOW_SECONDS } from "@/lib/venue-token";

const secret = "test-secret-that-is-at-least-32-characters";
const reg = { id: "6f1c2a9e-1b2c-4d5e-8f90-0a1b2c3d4e5f", token_version: 1 };

describe("ticket codes", () => {
  it("are 6 unambiguous characters, stable, and revocable", () => {
    const code = ticketCode(secret, reg);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(ticketCode(secret, reg)).toBe(code);
    expect(ticketCode(secret, { ...reg, token_version: 2 })).not.toBe(code);
  });
  it("normalize what people type", () => {
    expect(normalizeTicketCode(" k7q-2mx ")).toBe("K7Q2MX");
  });
});

describe("rotating venue tokens", () => {
  const eventId = "ev-1";
  const t0 = Date.UTC(2026, 11, 12, 16, 0, 0);

  it("verify within the window and a few minutes after", () => {
    const token = signVenueToken(secret, eventId, currentWindow(t0));
    expect(verifyVenueToken(secret, eventId, token, t0)).toBe("ok");
    expect(verifyVenueToken(secret, eventId, token, t0 + MAX_AGE_WINDOWS * WINDOW_SECONDS * 1000)).toBe("ok");
  });
  it("expire after ~5 minutes (a shared photo stops working)", () => {
    const token = signVenueToken(secret, eventId, currentWindow(t0));
    expect(verifyVenueToken(secret, eventId, token, t0 + (MAX_AGE_WINDOWS + 1) * WINDOW_SECONDS * 1000)).toBe("expired");
  });
  it("are bound to the event and the secret, and can't be forged", () => {
    const token = signVenueToken(secret, eventId, currentWindow(t0));
    expect(verifyVenueToken(secret, "ev-2", token, t0)).toBe("invalid");
    expect(verifyVenueToken("another-secret-of-sufficient-length-xx", eventId, token, t0)).toBe("invalid");
    const [w, sig] = token.split(".");
    expect(verifyVenueToken(secret, eventId, `${Number(w) + 5}.${sig}`, t0)).toBe("invalid");
    expect(verifyVenueToken(secret, eventId, "garbage", t0)).toBe("invalid");
  });
});
