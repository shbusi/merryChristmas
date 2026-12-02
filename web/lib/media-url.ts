// Browser-side media URL. NEXT_PUBLIC_MEDIA_BASE = R2 public bucket URL in production.
export const MEDIA_BASE = (process.env.NEXT_PUBLIC_MEDIA_BASE || '/media').replace(/\/$/, '');
export const mediaUrl = (songId: string, stem: string, key: number, rate = 1) =>
  `${MEDIA_BASE}/songs/${songId}/${stem}_k${key}${rate === 1 ? '' : `_t${Math.round(rate * 100)}`}.m4a`;
