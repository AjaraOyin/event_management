import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/safe-redirect";

describe("safeNextPath (blocks open redirects after login)", () => {
  it.each([
    ["/dashboard/events", "/dashboard/events"],
    ["/e/chess-night?x=1", "/e/chess-night?x=1"],
    ["//evil.com", "/dashboard"],
    ["/\\evil.com", "/dashboard"],
    ["https://evil.com", "/dashboard"],
    ["javascript:alert(1)", "/dashboard"],
    ["/ok\nSet-Cookie:x", "/dashboard"],
    [null, "/dashboard"],
    ["", "/dashboard"],
  ])("%j -> %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});
