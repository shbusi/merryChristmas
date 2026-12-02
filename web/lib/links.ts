// "Sheet music & related books" links on a song page (pure rules, tested).
// Links are added by the song's creator or an operator — never shown on the stage or in broadcasts.
export const LINK_KINDS = ['sheet', 'book', 'album', 'other'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type SongLink = { id: string; kind: LinkKind; title: string; url: string; sponsored?: boolean };
export const MAX_LINKS = 6;

export type LinkCheck = { ok: true; link: Omit<SongLink, 'id'> } | { ok: false; code: 'title' | 'url' | 'kind' };

/** https only, no credentials, a real host; title 2–80 chars. */
export function checkLink(raw: { kind?: unknown; title?: unknown; url?: unknown; sponsored?: unknown }): LinkCheck {
  const kind = String(raw.kind ?? '') as LinkKind;
  if (!LINK_KINDS.includes(kind)) return { ok: false, code: 'kind' };
  const title = String(raw.title ?? '').replace(/\s+/g, ' ').trim();
  if ([...title].length < 2 || [...title].length > 80) return { ok: false, code: 'title' };
  let u: URL;
  try { u = new URL(String(raw.url ?? '').trim()) } catch { return { ok: false, code: 'url' } }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.') || u.href.length > 500) return { ok: false, code: 'url' };
  return { ok: true, link: { kind, title, url: u.href, sponsored: raw.sponsored === true || undefined } };
}

const AMAZON = /(^|\.)amazon\.(com|co\.uk|ca|de|co\.jp|com\.mx|com\.br)$/;

/** Add our affiliate tag to Amazon links when one is configured. Returns the URL to use and whether we earn from it. */
export function withAffiliate(url: string, amazonTag: string | undefined): { url: string; affiliate: boolean } {
  if (!amazonTag) return { url, affiliate: false };
  try {
    const u = new URL(url);
    if (!AMAZON.test(u.hostname)) return { url, affiliate: false };
    u.searchParams.set('tag', amazonTag);
    return { url: u.href, affiliate: true };
  } catch { return { url, affiliate: false } }
}

export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } };
