/**
 * Every AsyncStorage key the app uses, in one place. The names match the ones
 * the existing screens already write, so nothing saved before is lost.
 */
export const KEYS = {
  profile: '@fittrack_ai_profile_v1',
  plan: '@fittrack_ai_weekly_plan_v1',
  sessions: '@fittrack_ai_workout_sessions_v1',
  history: '@fittrack_ai_workout_history_v1',
  food: '@fittrack_ai_food_entries_v1',
  weight: '@fittrack_ai_weight_history_v1',
  water: '@fittrack_ai_water_log_v1',
  recipes: '@fittrack_ai_saved_recipes_v1',
  cardio: '@fittrack_ai_cardio_history_v1',
  theme: '@fittrack_ai_theme_v1',
  stepsGoal: '@fittrack_ai_steps_goal_v1',

  // New in this release.
  waterHistory: '@fittrack_ai_water_history_v1',
  measurements: '@fittrack_ai_measurements_v1',
  habits: '@fittrack_ai_habits_v1',
  restPrefs: '@fittrack_ai_rest_prefs_v1',
  workoutClock: '@fittrack_ai_workout_clock_v1',
  photosIndex: '@fittrack_ai_photos_index_v1',
  customRoutes: '@fittrack_ai_custom_routes_v1',
  hapticsEnabled: '@fittrack_ai_haptics_enabled_v1',
  effortMode: '@fittrack_ai_effort_mode_v1',
  rotation: '@fittrack_ai_rotation_mode_v1',
  deloadStart: '@fittrack_ai_deload_start_v1',
  keepAwake: '@fittrack_ai_keep_awake_v1',
  muscleRanges: '@fittrack_ai_muscle_ranges_v1',
  appIconFollowsTheme: '@fittrack_ai_app_icon_follows_theme_v1',
  player: '@fittrack_ai_player_v1',
} as const;

/** Each progress photo is stored under its own key: PHOTO_PREFIX + id. */
export const PHOTO_PREFIX = '@fittrack_ai_photo_';

/** Every key the app owns starts with this. */
export const APP_KEY_PREFIX = '@fittrack_ai_';

/**
 * Data that should NOT travel in a backup: photos are large, and the
 * in-progress items below only make sense on the device that created them.
 */
export const BACKUP_EXCLUDED_PREFIXES: string[] = [
  // Photos are big, and an index without its photos would show blank tiles.
  PHOTO_PREFIX,
  KEYS.photosIndex,
  // In-progress items that only make sense on the device that created them.
  '@fittrack_ai_cardio_active_v1',
  KEYS.workoutClock,
  // Step counter state is tied to this phone's health data (the step GOAL is
  // a setting and IS backed up).
  '@fittrack_ai_steps_connected_v1',
  '@fittrack_ai_steps_backend_v1',
  '@fittrack_ai_steps_manual_v1',
  '@fittrack_ai_steps_prefer_manual_v1',
  '@fittrack_ai_food_scan_provider_v1',
];

export function isBackupKey(key: string): boolean {
  if (!key.startsWith(APP_KEY_PREFIX)) return false;
  return !BACKUP_EXCLUDED_PREFIXES.some((prefix) => key.startsWith(prefix));
}
