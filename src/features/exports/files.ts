import ExcelJS from "exceljs";
import Papa from "papaparse";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

/**
 * Spreadsheet builders. Dates are written as *wall-clock time in the event's
 * timezone* (Excel has no timezones), and the header says which zone it is.
 */

export type ColType = "text" | "datetime" | "number" | "percent";
export type Col = { key: string; header: string; type?: ColType };
export type Row = Record<string, string | number | boolean | null | undefined>;
export type Sheet = { name: string; columns: Col[]; rows: Row[]; timeZone?: string };
export type SummaryItem = { label: string; value: string | number | null; type?: ColType };

const INVALID_SHEET_CHARS = /[[\]:*?/\\]/g;

/** Excel sheet names: max 31 chars, no []:*?/\ , unique within a workbook. */
export function sheetName(raw: string, taken: Set<string>) {
  const base = (raw.replace(INVALID_SHEET_CHARS, " ").replace(/\s+/g, " ").trim() || "Sheet").slice(0, 31);
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i++) {
    const suffix = ` (${i})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  taken.add(name.toLowerCase());
  return name;
}

/** ISO instant -> Date whose UTC fields equal the wall-clock time in `timeZone` (what Excel will display). */
export function wallClockDate(iso: string, timeZone: string) {
  const z = new TZDate(new Date(iso), timeZone);
  return new Date(Date.UTC(z.getFullYear(), z.getMonth(), z.getDate(), z.getHours(), z.getMinutes(), z.getSeconds()));
}

export function wallClockText(iso: string, timeZone: string) {
  return format(new TZDate(new Date(iso), timeZone), "yyyy-MM-dd HH:mm");
}

function cellValue(v: Row[string], type: ColType | undefined, timeZone: string) {
  if (v === null || v === undefined || v === "") return null;
  if (type === "datetime" && typeof v === "string") return wallClockDate(v, timeZone);
  return v as string | number | boolean;
}

function displayLength(v: unknown) {
  if (v instanceof Date) return 16;
  return String(v ?? "").split("\n").reduce((m, l) => Math.max(m, l.length), 0);
}

function styleHeader(row: ExcelJS.Row, color: string) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.alignment = { vertical: "middle" };
  row.height = 22;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${color.replace("#", "").toUpperCase()}` } };
  });
}

export async function buildWorkbook(opts: {
  sheets: Sheet[];
  summary?: { title: string; items: SummaryItem[]; sheetTitle: string };
  brandColor?: string;
  creator?: string;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = opts.creator ?? "Gather";
  wb.created = new Date();
  const color = /^#[0-9a-f]{6}$/i.test(opts.brandColor ?? "") ? opts.brandColor! : "#4F46E5";
  const taken = new Set<string>();

  for (const sheet of opts.sheets) {
    const ws = wb.addWorksheet(sheetName(sheet.name, taken), { views: [{ state: "frozen", ySplit: 1 }] });
    const tz = sheet.timeZone ?? "UTC";
    ws.columns = sheet.columns.map((c) => ({ header: c.header, key: c.key }));
    styleHeader(ws.getRow(1), color);

    for (const r of sheet.rows) {
      ws.addRow(Object.fromEntries(sheet.columns.map((c) => [c.key, cellValue(r[c.key], c.type, tz)])));
    }

    sheet.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      if (c.type === "datetime") col.numFmt = "yyyy-mm-dd hh:mm";
      if (c.type === "percent") col.numFmt = "0.0%";
      const longest = Math.max(displayLength(c.header), ...sheet.rows.slice(0, 2000).map((r) => displayLength(r[c.key])));
      col.width = Math.min(Math.max(longest + 2, 10), 60);
    });
    if (sheet.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };
  }

  if (opts.summary) {
    const ws = wb.addWorksheet(sheetName(opts.summary.sheetTitle, taken));
    ws.getColumn(1).width = 28;
    ws.getColumn(2).width = 48;
    const title = ws.addRow([opts.summary.title]);
    title.font = { bold: true, size: 14 };
    ws.addRow([]);
    for (const item of opts.summary.items) {
      const row = ws.addRow([item.label, item.value ?? "—"]);
      row.getCell(1).font = { bold: true };
      if (item.type === "percent" && typeof item.value === "number") row.getCell(2).numFmt = "0.0%";
      row.getCell(2).alignment = { horizontal: "left" };
    }
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** CSV that Excel opens correctly (UTF-8 BOM, so accents in names survive). */
export function buildCsv(sheet: Sheet) {
  const tz = sheet.timeZone ?? "UTC";
  const data = sheet.rows.map((r) =>
    sheet.columns.map((c) => {
      const v = r[c.key];
      if (v === null || v === undefined) return "";
      if (c.type === "datetime" && typeof v === "string") return wallClockText(v, tz);
      if (c.type === "percent" && typeof v === "number") return `${(v * 100).toFixed(1)}%`;
      if (typeof v === "number" || typeof v === "boolean") return String(v);
      // text typed by participants could start with "=" and run as a formula
      return safeCell(String(v));
    }),
  );
  return "﻿" + Papa.unparse({ fields: sheet.columns.map((c) => c.header), data }, { newline: "\r\n" });
}

/** Neutralises spreadsheet formula injection ("=HYPERLINK(...)" typed into a name field). */
export function safeCell(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
