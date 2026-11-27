import Papa from "papaparse";
import { z } from "zod";

/**
 * Bulk-invite CSV: columns `email, name, group` (header row optional; French
 * headers `nom` / `groupe` / `club` also accepted). The same email may appear
 * on several rows to give one person several groups. Groups are matched by
 * name or slug, case- and accent-insensitively.
 */

export const MAX_BULK_INVITES = 200;

export type CsvRow = { line: number; email: string; name: string; group: string };

export type MergedInvite = {
  email: string;
  name: string | null;
  groupIds: string[];
  unknownGroups: string[];
  lines: number[];
};

export type CsvParseResult = {
  invites: MergedInvite[];
  invalidLines: { line: number; value: string }[];
  tooMany: boolean;
};

const HEADER_ALIASES: Record<string, keyof Omit<CsvRow, "line">> = {
  email: "email", "e-mail": "email", mail: "email", courriel: "email",
  name: "name", "full name": "name", nom: "name", "nom complet": "name",
  group: "group", groupe: "group", club: "group", clubs: "group", groups: "group",
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const emailOk = (s: string) => z.email().safeParse(s).success;

export function parseCsvRows(text: string): CsvRow[] {
  const { data } = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: "greedy" });
  if (data.length === 0) return [];

  // Header detection: the first row has no email and its cells match known names
  const first = data[0].map((c) => fold(c));
  const hasHeader = !first.some(emailOk) && first.some((c) => c in HEADER_ALIASES);
  const columns: (keyof Omit<CsvRow, "line"> | null)[] = hasHeader
    ? first.map((c) => HEADER_ALIASES[c] ?? null)
    : ["email", "name", "group"];

  return data.slice(hasHeader ? 1 : 0).map((cells, i) => {
    const row: CsvRow = { line: i + (hasHeader ? 2 : 1), email: "", name: "", group: "" };
    cells.forEach((cell, idx) => {
      const key = columns[idx];
      if (key) row[key] = cell.trim();
    });
    row.email = row.email.toLowerCase();
    return row;
  });
}

export function mergeInviteRows(rows: CsvRow[], groups: { id: string; name: string; slug: string }[]): CsvParseResult {
  const byKey = new Map<string, string>();
  for (const g of groups) {
    byKey.set(fold(g.name), g.id);
    byKey.set(fold(g.slug), g.id);
  }

  const invalidLines: CsvParseResult["invalidLines"] = [];
  const merged = new Map<string, MergedInvite>();

  for (const row of rows) {
    if (!emailOk(row.email)) {
      invalidLines.push({ line: row.line, value: row.email || "(empty)" });
      continue;
    }
    const entry = merged.get(row.email) ?? { email: row.email, name: null, groupIds: [], unknownGroups: [], lines: [] };
    entry.lines.push(row.line);
    if (row.name && !entry.name) entry.name = row.name.slice(0, 160);
    // one cell may hold several groups: "Robotics; Music"
    for (const part of row.group.split(/[;|]/).map((p) => p.trim()).filter(Boolean)) {
      const id = byKey.get(fold(part));
      if (id) {
        if (!entry.groupIds.includes(id)) entry.groupIds.push(id);
      } else if (!entry.unknownGroups.includes(part)) {
        entry.unknownGroups.push(part);
      }
    }
    merged.set(row.email, entry);
  }

  const invites = [...merged.values()];
  return { invites, invalidLines, tooMany: invites.length > MAX_BULK_INVITES };
}

export function parseInviteCsv(text: string, groups: { id: string; name: string; slug: string }[]) {
  return mergeInviteRows(parseCsvRows(text), groups);
}
