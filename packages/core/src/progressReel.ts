export interface ReelPhoto {
  id: string;
  user_id: string;
  captured_date: string;
  created_at: string;
  photo_uri: string;
}
export function progressReel(photos: readonly ReelPhoto[], owner: string, locale: string) {
  if (!owner || !photos.length || photos.some((p) => p.user_id !== owner || !p.photo_uri))
    throw Error('INVALID_REEL');
  const fmt = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const sorted = [...photos].sort(
    (a, b) =>
      a.captured_date.localeCompare(b.captured_date) ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
  return {
    durationMs: photos.length <= 20 ? 1000 : 500,
    frames: sorted.map((p) => ({
      uri: p.photo_uri,
      date: fmt.format(new Date(p.captured_date + 'T12:00:00Z')),
    })),
  };
}
export type ProgressReel = ReturnType<typeof progressReel>;
