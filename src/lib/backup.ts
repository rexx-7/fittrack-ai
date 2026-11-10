/**
 * Backup file format. A backup is plain JSON text so it can be shared through
 * any share sheet and pasted back in. Values are the raw strings that were in
 * storage, so restoring is byte-for-byte faithful.
 */
import { isBackupKey } from './keys';

export const BACKUP_APP = 'fittrack-ai';
export const BACKUP_VERSION = 1;

/** A restore larger than this is almost certainly not one of our backups. */
const MAX_BACKUP_CHARS = 8_000_000;

export type BackupFile = {
  app: string;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
};

/** Only app data goes into a backup (never photos or in-progress items). */
export function buildBackup(
  stored: Record<string, string | null>,
  now: Date = new Date(),
): { json: string; itemCount: number } {
  const data: Record<string, string> = {};

  Object.keys(stored)
    .sort()
    .forEach((key) => {
      const value = stored[key];
      if (isBackupKey(key) && typeof value === 'string') data[key] = value;
    });

  const file: BackupFile = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data,
  };

  return { json: JSON.stringify(file), itemCount: Object.keys(data).length };
}

export type ParsedBackup =
  | {
      ok: true;
      data: Record<string, string>;
      exportedAt: string;
      /** Entries in the file that were skipped as not belonging to the app. */
      ignored: number;
    }
  | { ok: false; error: string };

export function parseBackup(text: string): ParsedBackup {
  const trimmed = (text ?? '').trim();

  if (!trimmed) return { ok: false, error: 'Paste your backup text first.' };
  if (trimmed.length > MAX_BACKUP_CHARS) {
    return { ok: false, error: 'That text is too large to be a FitTrack backup.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'That is not valid backup text. Make sure you pasted all of it, from the first { to the last }.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'That is not a FitTrack backup.' };
  }

  const file = parsed as Record<string, unknown>;

  if (file.app !== BACKUP_APP) {
    return { ok: false, error: 'That is not a FitTrack backup.' };
  }
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) {
    return {
      ok: false,
      error: 'This backup was made by a newer version of the app. Update the app and try again.',
    };
  }
  if (!file.data || typeof file.data !== 'object' || Array.isArray(file.data)) {
    return { ok: false, error: 'This backup has no data in it.' };
  }

  const data: Record<string, string> = {};
  let ignored = 0;

  Object.entries(file.data as Record<string, unknown>).forEach(([key, value]) => {
    if (isBackupKey(key) && typeof value === 'string') data[key] = value;
    else ignored += 1;
  });

  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'This backup has no data in it.' };
  }

  return {
    ok: true,
    data,
    exportedAt: typeof file.exportedAt === 'string' ? file.exportedAt : '',
    ignored,
  };
}
