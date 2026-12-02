// Browser-side media URL. NEXT_PUBLIC_MEDIA_BASE = R2 public bucket URL in production.
export const MEDIA_BASE = (process.env.NEXT_PUBLIC_MEDIA_BASE || '/media').replace(/\/$/, '');
export const mediaUrl = (songId: string, stem: 'mr' | 'guide', key: number) => `${MEDIA_BASE}/songs/${songId}/${stem}_k${key}.m4a`;
