import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

/**
 * Event times are typed as *wall-clock* time in the event's timezone
 * ("18:00 in Kigali"), stored as UTC, and shown back in that timezone.
 * <input type="datetime-local"> uses the "YYYY-MM-DDTHH:mm" format.
 */
export const WALL_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** "2026-12-12T18:00" in "Africa/Kigali" -> "2026-12-12T16:00:00.000Z" */
export function wallTimeToUtc(local: string, timeZone: string): string {
  if (!WALL_TIME_RE.test(local)) throw new Error(`Invalid wall time: ${local}`);
  const [date, time] = local.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, h, mi, 0, timeZone).getTime()).toISOString();
}

/** "2026-12-12T16:00:00Z" in "Africa/Kigali" -> "2026-12-12T18:00" */
export function utcToWallTime(iso: string, timeZone: string): string {
  return format(new TZDate(new Date(iso), timeZone), "yyyy-MM-dd'T'HH:mm");
}

/** Optional variant for nullable columns / empty inputs. */
export const wallTimeToUtcOrNull = (local: string | null | undefined, timeZone: string) =>
  local ? wallTimeToUtc(local, timeZone) : null;
export const utcToWallTimeOrEmpty = (iso: string | null | undefined, timeZone: string) =>
  iso ? utcToWallTime(iso, timeZone) : "";

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
