import { Workout, exerciseKey } from './fitness';
import { WeightPoint } from './body';

/**
 * CSV in and out.
 *
 * Import understands the exports of Strong, Hevy and FitNotes. Export writes
 * one row per set. Everything here is plain functions on text, so nothing
 * touches storage until the screen decides to save.
 */

/* -------------------------------- parsing ---------------------------------- */

/** Splits CSV text into rows of fields. Handles quotes, commas, semicolons and tabs. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const counts: [string, number][] = [
    [',', (firstLine.match(/,/g) ?? []).length],
    [';', (firstLine.match(/;/g) ?? []).length],
    ['\t', (firstLine.match(/\t/g) ?? []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  const delimiter = counts[0][1] > 0 ? counts[0][0] : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

function esc(value: unknown): string {
  const s = value === undefined || value === null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/* --------------------------------- dates ----------------------------------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Reads the date formats these apps write. Done by hand because phones parse dates differently. */
export function parseDateTime(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4}),?\s*(?:(\d{1,2}):(\d{2}))?/);
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase());
    if (month < 0) return null;
    const d = new Date(+m[3], month, +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); // day/month/year
  if (m) {
    const d = new Date(+m[3], +m[2] - 1, +m[1], 12, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** "1h 5m", "45m", "1:05:00" or plain minutes to seconds. */
export function parseDuration(raw: string): number | undefined {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return undefined;
  const hm = s.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s)?$/);
  if (hm && (hm[1] || hm[2] || hm[3])) {
    return (+(hm[1] ?? 0)) * 3600 + (+(hm[2] ?? 0)) * 60 + +(hm[3] ?? 0);
  }
  const clock = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (clock) return clock[3] ? +clock[1] * 3600 + +clock[2] * 60 + +clock[3] : +clock[1] * 60 + +clock[2];
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 60) : undefined;
}

/* --------------------------------- muscles --------------------------------- */

const CATEGORY_MUSCLE: Record<string, string> = {
  chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps',
  legs: 'Legs', abs: 'Abs', core: 'Abs', glutes: 'Legs', calves: 'Legs', quads: 'Legs', hamstrings: 'Legs',
};

/** Best guess of the muscle group from an exercise name (these exports don't say). */
export function guessMuscle(name: string, category?: string): string {
  const cat = (category ?? '').trim().toLowerCase();
  if (cat && CATEGORY_MUSCLE[cat]) return CATEGORY_MUSCLE[cat];

  const n = name.toLowerCase();
  const has = (...words: string[]) => words.some((w) => n.includes(w));

  if (has('leg raise', 'hanging knee', 'crunch', 'sit-up', 'sit up', 'situp', 'plank', 'russian twist', 'ab wheel', 'ab roller', 'woodchop', 'cable twist', 'v-up', 'toes to bar')) return 'Abs';
  if (has('leg curl', 'leg extension', 'leg press', 'squat', 'lunge', 'calf', 'glute', 'hip thrust', 'hamstring', 'quad', 'romanian', 'stiff leg', 'stiff-leg', 'step up', 'step-up', 'hip abduct', 'hip adduct', 'good morning')) return 'Legs';
  if (has('triceps', 'tricep', 'skull', 'pushdown', 'push down', 'close grip bench', 'close-grip bench', 'jm press', 'dip')) {
    return has('chest dip') ? 'Chest' : 'Triceps';
  }
  if (has('bicep', 'biceps', 'curl', 'preacher', 'hammer')) return 'Biceps';
  if (has('lateral raise', 'front raise', 'rear delt', 'reverse fly', 'face pull', 'shoulder', 'overhead press', 'military', 'arnold', 'upright row', 'shrug')) {
    return has('shrug') ? 'Back' : 'Shoulders';
  }
  if (has('bench', 'chest', 'pec', 'fly', 'flye', 'push-up', 'push up', 'pushup', 'crossover')) return 'Chest';
  if (has('row', 'pull-up', 'pull up', 'pullup', 'chin', 'pulldown', 'pull down', 'lat ', 'deadlift', 'back extension', 'hyperextension', 'rack pull')) return 'Back';
  return 'Other';
}

/* --------------------------------- import ---------------------------------- */

export type ImportSource = 'strong' | 'hevy' | 'fitnotes';
export type WeightUnit = 'kg' | 'lb';

export type ImportedSet = {
  weight: string;
  reps: string;
  completed: true;
  kind?: 'warmup' | 'drop';
  /** Stored as RPE; RIR is 10 minus this. */
  effort?: number;
};

export type ImportedWorkout = {
  id: string;
  date: string;
  day: string;
  exercises: { id: string; name: string; muscle: string; sets: ImportedSet[] }[];
  completedSets: number;
  totalSets: number;
  totalVolume: number;
  v: 2;
  durationSec?: number;
  notes?: string;
  imported: ImportSource;
};

export type ImportPreview = {
  source: ImportSource;
  /** Weight unit the numbers were read as. */
  unit: WeightUnit;
  /** True when the file itself doesn't say (Strong), so the screen should ask. */
  unitIsAssumed: boolean;
  workouts: ImportedWorkout[];
  sets: number;
  exercises: number;
  skippedRows: number;
  firstDate?: string;
  lastDate?: string;
};

const LB_TO_KG = 0.45359237;

function toKg(value: number, unit: WeightUnit): number {
  const kg = unit === 'lb' ? value * LB_TO_KG : value;
  return Math.round(kg * 100) / 100;
}

function numberOf(raw: string | undefined): number {
  if (!raw) return 0;
  const n = parseFloat(raw.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

type Row = Record<string, string>;

function toObjects(rows: string[][]): { headers: string[]; objects: Row[] } {
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const objects = rows.slice(1).map((r) => {
    const o: Row = {};
    headers.forEach((h, i) => {
      o[h] = (r[i] ?? '').trim();
    });
    return o;
  });
  return { headers, objects };
}

export function detectSource(text: string): ImportSource | null {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;
  const h = rows[0].map((x) => x.trim().toLowerCase());
  const has = (name: string) => h.includes(name);
  if (has('exercise_title') || (has('title') && has('set_type'))) return 'hevy';
  if (has('workout name') && has('exercise name') && has('set order')) return 'strong';
  if (has('exercise') && has('reps') && (h.some((x) => x.startsWith('weight')) )) return 'fitnotes';
  return null;
}

type RawSet = {
  when: Date;
  title: string;
  duration?: number;
  exercise: string;
  muscle: string;
  weight: number;
  reps: number;
  kind?: 'warmup' | 'drop';
  effort?: number;
  notes?: string;
};

function assemble(source: ImportSource, sets: RawSet[], unit: WeightUnit, skipped: number, unitIsAssumed: boolean): ImportPreview {
  const groups = new Map<string, RawSet[]>();
  sets.forEach((s) => {
    const key = source === 'fitnotes' ? s.when.toDateString() : `${s.when.getTime()}|${s.title}`;
    const list = groups.get(key);
    if (list) list.push(s);
    else groups.set(key, [s]);
  });

  const workouts: ImportedWorkout[] = [];
  const names = new Set<string>();

  groups.forEach((list) => {
    const first = list[0];
    const byExercise = new Map<string, RawSet[]>();
    list.forEach((s) => {
      const k = s.exercise;
      const arr = byExercise.get(k);
      if (arr) arr.push(s);
      else byExercise.set(k, [s]);
    });

    const id = `import-${source}-${hash(`${first.when.toISOString()}|${first.title}|${list.length}`)}`;
    let completed = 0;
    let volume = 0;
    let idx = 0;

    const exercises = Array.from(byExercise.entries()).map(([name, ss]) => {
      names.add(exerciseKey(name));
      return {
        id: `${id}-${idx++}`,
        name,
        muscle: ss[0].muscle,
        sets: ss.map((s): ImportedSet => {
          completed += 1;
          const kg = toKg(s.weight, unit);
          if (s.kind !== 'warmup') volume += kg * s.reps;
          return {
            weight: String(kg),
            reps: String(s.reps),
            completed: true,
            ...(s.kind ? { kind: s.kind } : {}),
            ...(s.effort ? { effort: s.effort } : {}),
          };
        }),
      };
    });

    const notes = list.map((s) => s.notes).find((n) => n && n.trim());
    workouts.push({
      id,
      date: first.when.toISOString(),
      day: WEEKDAYS[first.when.getDay()],
      exercises,
      completedSets: completed,
      totalSets: completed,
      totalVolume: Math.round(volume),
      v: 2,
      ...(first.duration ? { durationSec: first.duration } : {}),
      ...(notes ? { notes } : {}),
      imported: source,
    });
  });

  workouts.sort((a, b) => (a.date < b.date ? 1 : -1));
  return {
    source,
    unit,
    unitIsAssumed,
    workouts,
    sets: sets.length,
    exercises: names.size,
    skippedRows: skipped,
    firstDate: workouts.length ? workouts[workouts.length - 1].date : undefined,
    lastDate: workouts.length ? workouts[0].date : undefined,
  };
}

export function importCsv(text: string, unitForStrong: WeightUnit = 'kg'): ImportPreview | null {
  const source = detectSource(text);
  if (!source) return null;
  const { headers, objects } = toObjects(parseCsv(text));
  const raw: RawSet[] = [];
  let skipped = 0;

  if (source === 'strong') {
    objects.forEach((o) => {
      const when = parseDateTime(o['date']);
      const reps = numberOf(o['reps']);
      const name = o['exercise name'];
      if (!when || !name || reps <= 0) {
        skipped++;
        return;
      }
      const order = (o['set order'] ?? '').trim().toUpperCase();
      const rpe = numberOf(o['rpe']);
      raw.push({
        when,
        title: o['workout name'] || 'Workout',
        duration: parseDuration(o['duration']),
        exercise: name,
        muscle: guessMuscle(name),
        weight: numberOf(o['weight']),
        reps,
        kind: order === 'W' ? 'warmup' : order === 'D' ? 'drop' : undefined,
        effort: rpe >= 1 && rpe <= 10 ? rpe : undefined,
        notes: o['workout notes'],
      });
    });
    return assemble('strong', raw, unitForStrong, skipped, true);
  }

  if (source === 'hevy') {
    const lbFile = headers.includes('weight_lbs');
    objects.forEach((o) => {
      const when = parseDateTime(o['start_time'] ?? o['date'] ?? '');
      const name = o['exercise_title'];
      const reps = numberOf(o['reps']);
      if (!when || !name || reps <= 0) {
        skipped++;
        return;
      }
      const type = (o['set_type'] ?? '').toLowerCase();
      const rpe = numberOf(o['rpe']);
      let duration: number | undefined;
      const end = parseDateTime(o['end_time'] ?? '');
      if (end && end > when) duration = Math.round((end.getTime() - when.getTime()) / 1000);
      raw.push({
        when,
        title: o['title'] || 'Workout',
        duration,
        exercise: name,
        muscle: guessMuscle(name),
        weight: numberOf(lbFile ? o['weight_lbs'] : o['weight_kg']),
        reps,
        kind: type === 'warmup' ? 'warmup' : type === 'dropset' ? 'drop' : undefined,
        effort: rpe >= 1 && rpe <= 10 ? rpe : undefined,
        notes: o['description'],
      });
    });
    return assemble('hevy', raw, lbFile ? 'lb' : 'kg', skipped, false);
  }

  // FitNotes: one row per set; the weight column says kgs or lbs.
  const weightHeader = headers.find((h) => h.startsWith('weight')) ?? 'weight (kgs)';
  const unit: WeightUnit = /lb/.test(weightHeader) ? 'lb' : 'kg';
  objects.forEach((o) => {
    const when = parseDateTime(o['date']);
    const name = o['exercise'];
    const reps = numberOf(o['reps']);
    const category = o['category'];
    if (!when || !name || reps <= 0 || (category ?? '').toLowerCase() === 'cardio') {
      skipped++;
      return;
    }
    raw.push({
      when,
      title: 'Workout',
      exercise: name,
      muscle: guessMuscle(name, category),
      weight: numberOf(o[weightHeader]),
      reps,
    });
  });
  return assemble('fitnotes', raw, unit, skipped, false);
}

/**
 * Adds imported workouts to existing history. Running the same import twice
 * adds nothing the second time.
 */
export function mergeImported(
  existing: unknown[],
  imported: ImportedWorkout[],
): { next: unknown[]; added: number; skipped: number } {
  const ids = new Set<string>();
  const fingerprints = new Set<string>();

  existing.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const r = item as Record<string, unknown>;
    if (typeof r.id === 'string') ids.add(r.id);
    if (typeof r.date === 'string') {
      fingerprints.add(`${r.date.slice(0, 16)}|${Number(r.totalSets) || 0}|${Number(r.totalVolume) || 0}`);
    }
  });

  const fresh: ImportedWorkout[] = [];
  imported.forEach((w) => {
    const fp = `${w.date.slice(0, 16)}|${w.totalSets}|${w.totalVolume}`;
    if (ids.has(w.id) || fingerprints.has(fp)) return;
    ids.add(w.id);
    fingerprints.add(fp);
    fresh.push(w);
  });

  const next = [...existing, ...fresh].sort((a, b) => {
    const da = (a as { date?: string }).date ?? '';
    const db = (b as { date?: string }).date ?? '';
    return da < db ? 1 : -1;
  });
  return { next, added: fresh.length, skipped: imported.length - fresh.length };
}

/* --------------------------------- export ---------------------------------- */

export function workoutsToCsv(workouts: Workout[]): string {
  const header = [
    'Date', 'Time', 'Workout', 'Exercise', 'Muscle', 'Set', 'Type',
    'Weight (kg)', 'Reps', 'RPE', 'Done', 'Duration (min)', 'Notes',
  ];
  const lines = [header.map(esc).join(',')];

  [...workouts].sort((a, b) => a.time - b.time).forEach((w) => {
    const d = new Date(w.time);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    w.exercises.forEach((ex) => {
      ex.sets.forEach((s, i) => {
        lines.push(
          [
            w.dateKey, time, w.day ?? '', ex.name, ex.muscle, i + 1,
            s.kind === 'warmup' ? 'warmup' : s.kind === 'drop' ? 'dropset' : 'normal',
            s.weight, s.reps, s.effort ?? '', s.completed ? 'yes' : 'no',
            w.durationSec ? Math.round(w.durationSec / 60) : '', i === 0 && ex === w.exercises[0] ? w.notes ?? '' : '',
          ].map(esc).join(','),
        );
      });
    });
  });
  return lines.join('\n');
}

export function weightsToCsv(weights: WeightPoint[]): string {
  const lines = ['Date,Weight (kg)'];
  [...weights].forEach((w) => {
    const anyW = w as unknown as { dateKey?: string; date?: string; kg?: number; weight?: number };
    lines.push([esc(anyW.dateKey ?? anyW.date ?? ''), esc(anyW.kg ?? anyW.weight ?? '')].join(','));
  });
  return lines.join('\n');
}
