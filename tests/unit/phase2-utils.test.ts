import { describe, expect, it } from "vitest";
import { accessibleOn, brandAttrs, contrastRatio, DARK_SURFACE, LIGHT_SURFACE, readableTextOn } from "@/lib/brand";
import { isReservedEmail } from "@/lib/email/reserved";
import { emailLayout, esc } from "@/lib/email/layout";
import { inviteEmail } from "@/lib/email/templates/invite";
import { randomToken, sha256 } from "@/lib/tokens";
import { slugify } from "@/lib/slug";
import { settingsSchema, splitDomains } from "@/features/settings/schema";

describe("brand colors", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });
  it("picks readable text on the brand color", () => {
    expect(readableTextOn("#4F46E5")).toBe("#ffffff"); // indigo -> white
    expect(readableTextOn("#FDE047")).toBe("#0a0a0a"); // yellow -> black
  });
  it("ignores invalid colors", () => {
    expect(brandAttrs("red")).toEqual({});
    expect(brandAttrs(null)).toEqual({});
  });
  it.each(["#4F46E5", "#FACC15", "#0EA5E9", "#111111", "#FFFFFF", "#F97316"])(
    "keeps %s readable as text in both themes (WCAG AA 4.5:1)",
    (hex) => {
      expect(contrastRatio(accessibleOn(hex, LIGHT_SURFACE), LIGHT_SURFACE)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accessibleOn(hex, DARK_SURFACE), DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accessibleOn(hex, "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    },
  );
  it("leaves a color alone when it already passes", () => {
    expect(accessibleOn("#1d4ed8", LIGHT_SURFACE)).toBe("#1d4ed8");
  });
  it("gives the button text a readable color on each shade", () => {
    const { style } = brandAttrs("#4F46E5") as { style: Record<string, string> };
    for (const theme of ["light", "dark"]) {
      expect(contrastRatio(style[`--brand-${theme}`], style[`--brand-${theme}-fg`])).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("email safety", () => {
  it.each([
    ["admin@demo.example.test", true],
    ["a@example.com", true],
    ["a@sub.example.org", true],
    ["someone@andrew.cmu.edu", false],
    ["x@gmail.com", false],
  ])("reserved(%s) = %s", (email, expected) => expect(isReservedEmail(email)).toBe(expected));

  it("escapes HTML in user-controlled text", () => {
    expect(esc(`<script>alert("x")</script>`)).toBe("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });

  it("never lets an org name inject HTML into emails", () => {
    const html = emailLayout({ brand: { orgName: "<img src=x onerror=alert(1)>", color: "#4F46E5" }, preheader: "p", bodyHtml: "", footer: "f" });
    expect(html).not.toContain("<img src=x");
  });

  it("renders the invite email in French", () => {
    const mail = inviteEmail({
      locale: "fr",
      to: { email: "a@b.c", name: "Aline" },
      brand: { orgName: "CMU Africa", color: "#4F46E5" },
      inviterName: "Amina",
      role: "moderator",
      groupNames: ["Robotique"],
      url: "https://gather.test/invite/abc",
      expiresInDays: 7,
    });
    expect(mail.subject).toBe("Vous êtes invité à rejoindre CMU Africa sur Gather");
    expect(mail.text).toContain("Bonjour Aline,");
    expect(mail.text).toContain("en tant que modérateur");
    expect(mail.html).toContain("https://gather.test/invite/abc");
  });
});

describe("tokens", () => {
  it("are long, URL-safe and unique", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });
  it("hash deterministically", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("slugs", () => {
  it.each([
    ["Débat & Société!", "debat-societe"],
    ["  Robotics Club  ", "robotics-club"],
    ["C++ / Python", "c-python"],
  ])("%s -> %s", (input, expected) => expect(slugify(input)).toBe(expected));
});

describe("settings validation", () => {
  const valid = {
    name: "CMU Africa", primary_color: "#4F46E5", timezone: "Africa/Kigali", default_locale: "en" as const,
    default_registration_mode: "members_only" as const, allowed_email_domains: ["@andrew.cmu.edu", "CMU.edu"],
    require_event_approval: false, is_public: true,
    group_label_singular: { en: "Club", fr: "Club" }, group_label_plural: { en: "Clubs", fr: "Clubs" },
  };
  it("normalizes domains", () => {
    expect(settingsSchema.parse(valid).allowed_email_domains).toEqual(["andrew.cmu.edu", "cmu.edu"]);
  });
  it("rejects bad timezones and domains", () => {
    expect(settingsSchema.safeParse({ ...valid, timezone: "Mars/Olympus" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...valid, allowed_email_domains: ["not a domain"] }).success).toBe(false);
  });
  it("splits a pasted list", () => {
    expect(splitDomains("a.edu, b.edu\n c.edu;;")).toEqual(["a.edu", "b.edu", "c.edu"]);
  });
});
