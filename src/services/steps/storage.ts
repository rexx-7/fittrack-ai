import AsyncStorage from '@react-native-async-storage/async-storage';

const GOAL_KEY = '@fittrack_ai_steps_goal_v1';
const CONNECTED_KEY = '@fittrack_ai_steps_connected_v1';

/** Set when the user chooses typed / Shortcut steps over Apple Health. */
export const PREFER_MANUAL_KEY = '@fittrack_ai_steps_prefer_manual_v1';

export const DEFAULT_GOAL = 10000;
export const MIN_GOAL = 1000;
export const MAX_GOAL = 50000;
export const GOAL_STEP = 500;

export function clampGoal(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GOAL;
  const rounded = Math.round(value / GOAL_STEP) * GOAL_STEP;
  return Math.min(MAX_GOAL, Math.max(MIN_GOAL, rounded));
}

export async function loadGoal(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(GOAL_KEY);
    return raw === null ? DEFAULT_GOAL : clampGoal(Number(raw));
  } catch {
    return DEFAULT_GOAL;
  }
}

export async function saveGoal(goal: number): Promise<void> {
  try {
    await AsyncStorage.setItem(GOAL_KEY, String(clampGoal(goal)));
  } catch {
    /* non-fatal */
  }
}

/** Whether the user has been through the "connect health data" flow. */
export async function loadConnected(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CONNECTED_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function saveConnected(connected: boolean): Promise<void> {
  try {
    if (connected) await AsyncStorage.setItem(CONNECTED_KEY, '1');
    else await AsyncStorage.removeItem(CONNECTED_KEY);
  } catch {
    /* non-fatal */
  }
}
