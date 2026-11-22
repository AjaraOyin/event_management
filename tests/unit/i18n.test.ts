import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { matchAcceptLanguage } from "@/i18n/config";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("translations", () => {
  it("French has exactly the same keys as English", () => {
    expect(keys(fr).sort()).toEqual(keys(en).sort());
  });

  it("no translation is empty", () => {
    const empty = (o: object): boolean =>
      Object.values(o).some((v) => (typeof v === "string" ? v.trim() === "" : empty(v)));
    expect(empty(en)).toBe(false);
    expect(empty(fr)).toBe(false);
  });
});

describe("matchAcceptLanguage", () => {
  it.each([
    ["fr-RW,fr;q=0.9,en;q=0.8", "fr"],
    ["en-US,en;q=0.9", "en"],
    ["rw;q=1, fr;q=0.5", "fr"],
    ["de-DE", null],
    ["", null],
  ])("%s -> %s", (header, expected) => {
    expect(matchAcceptLanguage(header)).toBe(expected);
  });
});
