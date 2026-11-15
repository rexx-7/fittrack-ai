/**
 * Route paths. They're cast so they type-check whether or not expo-router's
 * typed routes have been regenerated yet (new screens only appear in the
 * generated types after the dev server restarts).
 */
export const ROUTES = {
  home: '/' as never,
  workout: '/workout' as never,
  nutrition: '/nutrition' as never,
  progress: '/progress' as never,
  profile: '/profile' as never,
  history: '/workout-history' as never,
  exerciseProgress: '/exercise-progress' as never,
  insights: '/insights' as never,
  measurements: '/measurements' as never,
  photos: '/photos' as never,
  backup: '/backup' as never,
  importExport: '/import-export' as never,
  cardio: '/cardio' as never,
  territory: '/territory' as never,
};
