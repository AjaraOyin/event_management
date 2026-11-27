import { describe, expect, it } from "vitest";
import { MAX_BULK_INVITES, parseInviteCsv } from "@/features/team/csv";

const groups = [
  { id: "g-rob", name: "Robotics Club", slug: "robotics" },
  { id: "g-deb", name: "Débat & Société", slug: "debate" },
  { id: "g-mus", name: "Music Club", slug: "music" },
];

describe("bulk invite CSV", () => {
  it("parses a file with a header row", () => {
    const res = parseInviteCsv("email,name,group\nana@x.com,Ana,Robotics Club\n", groups);
    expect(res.invites).toEqual([{ email: "ana@x.com", name: "Ana", groupIds: ["g-rob"], unknownGroups: [], lines: [2] }]);
  });

  it("parses a file without header, and French headers in any order", () => {
    expect(parseInviteCsv("ana@x.com,Ana,robotics", groups).invites[0].groupIds).toEqual(["g-rob"]);
    const fr = parseInviteCsv("groupe;nom;courriel\nmusic;Jean;jean@x.com", groups);
    expect(fr.invites[0]).toMatchObject({ email: "jean@x.com", name: "Jean", groupIds: ["g-mus"] });
  });

  it("matches groups by name or slug, ignoring case and accents", () => {
    const res = parseInviteCsv("a@x.com,A,DEBAT & SOCIETE\nb@x.com,B,debate", groups);
    expect(res.invites.map((i) => i.groupIds)).toEqual([["g-deb"], ["g-deb"]]);
  });

  it("merges repeated emails into one invite with several groups", () => {
    const res = parseInviteCsv("email,name,group\nAna@X.com,Ana,robotics\nana@x.com,,music\nana@x.com,,Robotics Club", groups);
    expect(res.invites).toHaveLength(1);
    expect(res.invites[0]).toMatchObject({ email: "ana@x.com", name: "Ana", groupIds: ["g-rob", "g-mus"], lines: [2, 3, 4] });
  });

  it("supports several groups in one cell", () => {
    const res = parseInviteCsv('a@x.com,A,"robotics; music"', groups);
    expect(res.invites[0].groupIds).toEqual(["g-rob", "g-mus"]);
  });

  it("reports unknown groups and invalid emails with line numbers", () => {
    const res = parseInviteCsv("email,name,group\nnot-an-email,X,robotics\nb@x.com,B,Chess", groups);
    expect(res.invalidLines).toEqual([{ line: 2, value: "not-an-email" }]);
    expect(res.invites[0].unknownGroups).toEqual(["Chess"]);
  });

  it("handles a BOM (Excel exports) and blank lines", () => {
    const res = parseInviteCsv("﻿email,name,group\n\na@x.com,A,music\n\n", groups);
    expect(res.invites).toHaveLength(1);
  });

  it("flags files over the limit", () => {
    const rows = Array.from({ length: MAX_BULK_INVITES + 1 }, (_, i) => `u${i}@x.com,U,music`).join("\n");
    expect(parseInviteCsv(rows, groups).tooMany).toBe(true);
  });
});
