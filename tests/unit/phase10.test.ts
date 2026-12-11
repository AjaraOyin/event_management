import { describe, expect, it } from "vitest";
import { buildCsp, newNonce } from "@/lib/security/csp";

const directives = (csp: string) =>
  Object.fromEntries(csp.split(";").map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));

describe("content security policy", () => {
  const prod = directives(buildCsp({ nonce: "abc123", supabaseUrl: "https://ref.supabase.co", dev: false }));
  const dev = directives(buildCsp({ nonce: "abc123", supabaseUrl: "http://127.0.0.1:54321", dev: true }));

  it("only runs scripts that carry the request's nonce", () => {
    expect(prod["script-src"]).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(prod["script-src"]).not.toContain("'unsafe-inline'");
    expect(prod["script-src"]).not.toContain("'unsafe-eval'");
  });

  it("allows eval only in development (React error stacks)", () => {
    expect(dev["script-src"]).toContain("'unsafe-eval'");
  });

  it("lets the browser reach Supabase (REST, storage, Realtime) and Turnstile only", () => {
    expect(prod["connect-src"]).toEqual(["'self'", "https://ref.supabase.co", "wss://ref.supabase.co", "https://challenges.cloudflare.com"]);
    expect(dev["connect-src"]).toContain("ws://127.0.0.1:54321");
    expect(prod["frame-src"]).toEqual(["https://challenges.cloudflare.com"]);
  });

  it("blocks framing, plugins and base-tag tricks", () => {
    expect(prod["frame-ancestors"]).toEqual(["'none'"]);
    expect(prod["object-src"]).toEqual(["'none'"]);
    expect(prod["base-uri"]).toEqual(["'self'"]);
    expect(prod["form-action"]).toEqual(["'self'"]);
  });

  it("upgrades insecure requests in production only", () => {
    expect("upgrade-insecure-requests" in prod).toBe(true);
    expect("upgrade-insecure-requests" in dev).toBe(false);
  });

  it("makes a fresh, unguessable nonce each time", () => {
    const a = newNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(newNonce()).not.toBe(a);
  });
});
