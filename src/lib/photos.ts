/** Pure helpers for the progress-photo index. */
import { daysBetween, parseDateKey, toDateKey } from './dates';

export type PhotoMeta = {
  id: string;
  /** Local day, "YYYY-MM-DD". */
  date: string;
  /** Body weight (kg) at the time, if a weigh-in existed. */
  weight?: number;
};

/** Photos are stored on the device, so keep the total modest. */
export const MAX_PHOTOS = 24;

/** Clean photo index, newest first. */
export function normalizePhotoIndex(raw: unknown): PhotoMeta[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const photos: PhotoMeta[] = [];

  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const r = item as Record<string, unknown>;

    const id = typeof r.id === 'string' ? r.id : '';
    const date = typeof r.date === 'string' ? toDateKey(r.date) : '';
    if (!id || !date || seen.has(id)) return;
    seen.add(id);

    const weight = Number(r.weight);
    photos.push({
      id,
      date,
      weight: Number.isFinite(weight) && weight > 0 ? weight : undefined,
    });
  });

  return photos.sort((a, b) => b.date.localeCompare(a.date));
}

export type CompareSummary = {
  /** The earlier and later photo, in that order. */
  before: PhotoMeta;
  after: PhotoMeta;
  days: number;
  weightDelta: number | null;
};

/** Orders two photos by date and works out the gap between them. */
export function compareSummary(a: PhotoMeta, b: PhotoMeta): CompareSummary {
  const [before, after] = a.date <= b.date ? [a, b] : [b, a];

  return {
    before,
    after,
    days: daysBetween(parseDateKey(before.date), parseDateKey(after.date)),
    weightDelta:
      before.weight !== undefined && after.weight !== undefined
        ? after.weight - before.weight
        : null,
  };
}
