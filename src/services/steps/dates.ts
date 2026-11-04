/** Local-time helpers. Steps are counted per LOCAL calendar day. */

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n); // calendar-aware, so DST changes are handled
  return x;
}

/** "YYYY-MM-DD" in local time. */
export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type DayRange = {
  key: string;
  start: Date;
  /** Next midnight — or `now` for today, so we never ask for the future. */
  end: Date;
  isToday: boolean;
};

/** The last `n` days, oldest first, ending with today. */
export function lastNDays(n: number, now: Date = new Date()): DayRange[] {
  const today = startOfDay(now);
  const out: DayRange[] = [];

  for (let i = n - 1; i >= 0; i--) {
    const start = addDays(today, -i);
    const isToday = i === 0;

    out.push({
      key: dateKey(start),
      start,
      end: isToday ? new Date(now) : addDays(start, 1),
      isToday,
    });
  }

  return out;
}
