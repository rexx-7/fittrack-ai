/**
 * "Daily stack": a tiny checklist for supplements and daily habits
 * (creatine, whey, vitamins...) with a streak per item. Pure logic.
 */
import { addDays, dateKey, startOfDay } from './dates';

export type Habit = { id: string; name: string };

export type HabitsState = {
  items: Habit[];
  /** day key -> ids that were done that day */
  log: Record<string, string[]>;
};

export const EMPTY_HABITS: HabitsState = { items: [], log: {} };

export const HABIT_SUGGESTIONS = [
  'Creatine',
  'Whey protein',
  'Multivitamin',
  'Vitamin D',
  'Fish oil',
];

export const MAX_HABITS = 12;
const MAX_NAME_LENGTH = 28;

export function normalizeHabits(raw: unknown): HabitsState {
  if (!raw || typeof raw !== 'object') return { items: [], log: {} };
  const r = raw as Record<string, unknown>;

  const items: Habit[] = [];
  const seen = new Set<string>();

  if (Array.isArray(r.items)) {
    r.items.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const h = item as Record<string, unknown>;
      const id = typeof h.id === 'string' ? h.id : '';
      const name = typeof h.name === 'string' ? h.name.trim() : '';
      if (!id || !name || seen.has(id)) return;
      seen.add(id);
      items.push({ id, name: name.slice(0, MAX_NAME_LENGTH) });
    });
  }

  const log: Record<string, string[]> = {};

  if (r.log && typeof r.log === 'object' && !Array.isArray(r.log)) {
    Object.entries(r.log as Record<string, unknown>).forEach(([day, ids]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(ids)) return;
      const valid = ids.filter(
        (id): id is string => typeof id === 'string' && seen.has(id),
      );
      if (valid.length > 0) log[day] = Array.from(new Set(valid));
    });
  }

  return { items: items.slice(0, MAX_HABITS), log };
}

/** Adds an item. Returns the same state when the name is empty, a repeat, or the list is full. */
export function addHabit(state: HabitsState, name: string, id: string): HabitsState {
  const clean = name.trim().slice(0, MAX_NAME_LENGTH);
  if (!clean || state.items.length >= MAX_HABITS) return state;

  const exists = state.items.some(
    (h) => h.name.toLowerCase() === clean.toLowerCase(),
  );
  if (exists) return state;

  return { ...state, items: [...state.items, { id, name: clean }] };
}

export function removeHabit(state: HabitsState, id: string): HabitsState {
  const log: Record<string, string[]> = {};

  Object.entries(state.log).forEach(([day, ids]) => {
    const rest = ids.filter((x) => x !== id);
    if (rest.length > 0) log[day] = rest;
  });

  return { items: state.items.filter((h) => h.id !== id), log };
}

export function isDone(state: HabitsState, day: string, id: string): boolean {
  return (state.log[day] ?? []).includes(id);
}

export function toggleHabit(state: HabitsState, day: string, id: string): HabitsState {
  if (!state.items.some((h) => h.id === id)) return state;

  const current = state.log[day] ?? [];
  const next = current.includes(id)
    ? current.filter((x) => x !== id)
    : [...current, id];

  const log = { ...state.log };
  if (next.length > 0) log[day] = next;
  else delete log[day];

  return { ...state, log };
}

/** Consecutive days done, ending today (or yesterday if today isn't done yet). */
export function habitStreak(
  state: HabitsState,
  id: string,
  today: Date = new Date(),
): number {
  let cursor = startOfDay(today);
  if (!isDone(state, dateKey(cursor), id)) cursor = addDays(cursor, -1);

  let streak = 0;
  for (let i = 0; i < 730; i++) {
    if (!isDone(state, dateKey(cursor), id)) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

/** Drops very old days so the stored log doesn't grow forever. */
export function pruneLog(
  state: HabitsState,
  today: Date = new Date(),
  keepDays = 120,
): HabitsState {
  const oldest = dateKey(addDays(startOfDay(today), -keepDays));
  const log: Record<string, string[]> = {};

  Object.entries(state.log).forEach(([day, ids]) => {
    if (day >= oldest) log[day] = ids;
  });

  return { ...state, log };
}
