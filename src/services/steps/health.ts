import type { StepsProvider } from './types';

/**
 * Web (and any platform without a health integration): no provider, so the
 * app falls back to manual entry. The real implementations are in
 * health.ios.ts and health.android.ts — Metro picks the right file per
 * platform, which also keeps the native libraries out of the web bundle.
 */
export const healthProvider: StepsProvider | null = null;
