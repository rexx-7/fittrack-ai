/**
 * Local-time date helpers. Everything in FitTrack is bucketed by the user's
 * LOCAL calendar day ("YYYY-MM-DD"), never by UTC.
 */

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Monday-first short labels, matching the week layout used in the app. */
export const WEEK_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** "YYYY-MM-DD" in local time. */
export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Calendar-aware (DST-safe) day arithmetic. */
export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Monday 00:00 (local) of the week containing `d`. */
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const sinceMonday = (x.getDay() + 6) % 7;
  return addDays(x, -sinceMonday);
}

/** Local midnight for a "YYYY-MM-DD" key. Invalid input gives an Invalid Date. */
export function parseDateKey(key: string): Date {
  const parts = String(key).split('-').map(Number);

  if (parts.length === 3 && parts.every((p) => Number.isFinite(p))) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  return new Date(NaN);
}

/**
 * Any date string (a bare "YYYY-MM-DD" or a full ISO timestamp) as a local
 * day key. Returns '' when it can't be parsed.
 */
export function toDateKey(value: string): string {
  if (typeof value !== 'string' || !value) return '';

  // A bare day key is already local; don't round-trip it through UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : dateKey(d);
}

/** Whole calendar days from `a` to `b` (positive when b is later). */
export function daysBetween(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

/** "8 Nov" style label for a day key. */
export function shortDate(key: string): string {
  const d = parseDateKey(key);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "m:ss" or "h:mm:ss" for a number of seconds. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  return h > 0
    ? `${h}:${pad2(m)}:${pad2(sec)}`
    : `${m}:${pad2(sec)}`;
}

/** "42 min" / "1 h 05 min" for a number of seconds. */
export function formatDurationShort(totalSeconds: number): string {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${pad2(minutes % 60)} min`;
}

/** "Jun '27": a compact month-and-year label for tight spaces. */
export function shortMonthYear(date: Date): string {
  const month = date.toLocaleDateString(undefined, { month: 'short' });
  return `${month} '${String(date.getFullYear()).slice(-2)}`;
}
