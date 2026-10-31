/**
 * Remote exercise media URLs.
 * Add this public endpoint to the project's .env file:
 * EXPO_PUBLIC_IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/YOUR_IMAGEKIT_ID
 *
 * Only the public URL endpoint belongs in the Expo app. Never put the
 * ImageKit private key in an EXPO_PUBLIC_ variable or in app code.
 */
const IMAGEKIT_ENDPOINT = (process.env.EXPO_PUBLIC_IMAGEKIT_URL_ENDPOINT ?? '').replace(/\/$/, '');

export type ExerciseMediaUrls = {
  still: string;
  clip: string;
};

export function getExerciseMediaById(id: string): ExerciseMediaUrls {
  const normalizedId = String(id).padStart(4, '0');
  if (!IMAGEKIT_ENDPOINT) {
    return { still: '', clip: '' };
  }

  return {
    still: `${IMAGEKIT_ENDPOINT}/fittrack-exercises/still/${normalizedId}.webp`,
    clip: `${IMAGEKIT_ENDPOINT}/fittrack-exercises/clip/${normalizedId}.mp4`,
  };
}
