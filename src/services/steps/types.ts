/**
 * Step counting is split into small pieces so that everything which touches a
 * native health library lives in ONE file per platform (health.ios.ts and
 * health.android.ts). Everything else — the hook, the card, the maths — only
 * talks to this interface, so it works the same everywhere and can be tested
 * without a device.
 */

export type StepsSource = 'healthkit' | 'healthconnect' | 'manual';

export type DaySteps = {
  /** Local calendar day, e.g. "2026-11-01". */
  key: string;
  /** Local midnight of that day (ms since epoch). */
  ts: number;
  steps: number;
};

export type Availability = {
  available: boolean;
  /** Shown to the user when `available` is false. */
  reason?: string;
};

export interface StepsProvider {
  source: StepsSource;
  /** "Apple Health", "Health Connect", "Manual entry" */
  label: string;

  availability(): Promise<Availability>;

  /**
   * Whether we may read steps. On iOS this can't be known (Apple hides
   * whether READ access was granted, for privacy), so it reports whether the
   * user has been through the connect flow.
   */
  hasPermission(): Promise<boolean>;

  /** Shows the system permission prompt. Resolves true when the user is connected. */
  requestPermission(): Promise<boolean>;

  /**
   * Total steps in [start, end), already de-duplicated across sources
   * (phone + watch) by the platform.
   */
  getSteps(start: Date, end: Date): Promise<number>;

  /** Why the last connect attempt failed, in plain words (for the card). */
  lastError?: string;

  /** Where to send the user to change permissions / install the service. */
  openSettings?(): Promise<void>;
}
