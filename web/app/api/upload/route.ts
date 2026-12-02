import { i18nForRequest } from '@/lib/i18n/server';
import { isLocale } from '@/lib/i18n/locales';
import { buildTrack, TrackError, type TrackInput } from '@/lib/track-input';
import type { LyricTrack } from '@/lib/tracks';
import { parseLrc } from '@/lib/lyrics';
import { userFromRequest } from '@/lib/auth';
import { creatorForUser, newId, upsertSong, type Rights } from '@/lib/store';
import { processSongInBackground, saveUpload } from '@/lib/songs';
import { fail, json } from '@/lib/http';

const MAX_BYTES = 50 * 1024 * 1024;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i;

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  let form: FormData;
  try { form = await req.formData() } catch { return fail(t('err.upload.form')) }

  const title = String(form.get('title') ?? '').trim().slice(0, 120);
  const creatorName = (String(form.get('creatorName') ?? '').trim() || user.name).slice(0, 80);
  const rights = String(form.get('rights') ?? '');
  const source = String(form.get('source') ?? '').trim().slice(0, 200);
  const lrc = String(form.get('lrc') ?? '');
  const mr = form.get('mr');
  const guide = form.get('guide');
  const midi = form.get('midi');
  const partFiles = Object.fromEntries(['alto', 'tenor', 'bass'].map(p => [p, form.get(`part_${p}`)]).filter(([, f]) => f instanceof File && f.size > 0)) as Record<string, File>;

  if (!title || !creatorName) return fail(t('err.upload.titleCreator'));
  if (rights === 'licensed') return fail(t('err.upload.licensed'));
  if (rights !== 'pd' && rights !== 'original') return fail(t('err.upload.rights'));
  if (form.get('attest') !== 'on') return fail(t('err.upload.attest'));
  if (!(mr instanceof File) || mr.size === 0) return fail(t('err.upload.noMr'));
  if (midi instanceof File && midi.size > 0 && (midi.size > 1024 * 1024 || !/\.midi?$/i.test(midi.name))) return fail(t('err.upload.midi'));
  for (const f of [mr, guide, ...Object.values(partFiles)]) {
    if (!(f instanceof File) || f.size === 0) continue;
    if (f.size > MAX_BYTES) return fail(t('err.upload.tooBig'));
    if (!AUDIO_EXT.test(f.name)) return fail(t('err.upload.type'));
  }
  const lyrics = parseLrc(lrc);
  if (!lyrics.length) return fail(t('err.upload.lrc'));
  const lang = String(form.get('lang') ?? '');
  if (!isLocale(lang)) return fail(t('err.upload.lang'));
  // Optional extra-language tracks, checked before anything is written.
  let inputs: TrackInput[] = [];
  try { inputs = JSON.parse(String(form.get('tracks') ?? '[]')) } catch { return fail(t('err.upload.form')) }
  if (!Array.isArray(inputs) || inputs.length > 12) return fail(t('err.track.tooMany'));
  const tracks: LyricTrack[] = [];
  try {
    for (const input of inputs) tracks.push(buildTrack(input, { lang, lyrics }, { id: newId('tr'), by: creatorName }));
  } catch (e) {
    if (e instanceof TrackError) return fail(`${t('upload.track.n', { n: tracks.length + 1 })}: ${t(`err.${e.code}`, e.vars)}`);
    throw e;
  }

  const id = newId('s');
  const creator = await creatorForUser(user.id, creatorName);
  const mrPath = saveUpload(id, mr.name, Buffer.from(await mr.arrayBuffer()));
  const guidePath = guide instanceof File && guide.size > 0 ? saveUpload(id, 'guide-' + guide.name, Buffer.from(await guide.arrayBuffer())) : undefined;
  const midiPath = midi instanceof File && midi.size > 0 ? saveUpload(id, 'melody.mid', Buffer.from(await midi.arrayBuffer())) : undefined;
  const partPaths: Record<string, string> = {};
  for (const [name, f] of Object.entries(partFiles)) partPaths[name] = saveUpload(id, `part-${name}-${f.name}`, Buffer.from(await f.arrayBuffer()));

  await upsertSong({
    id, title, creatorId: creator.id, creatorName: creator.name, rights: rights as Rights, source,
    status: 'processing', keys: [], hasGuide: false, durationSec: 0, lyrics, lang, tracks,
    titles: Object.fromEntries(tracks.filter(x => x.title).map(x => [x.lang, x.title!])),
    createdAt: new Date().toISOString(),
  });
  processSongInBackground(id, mrPath, guidePath, { midiPath, partPaths });
  return json({ id }, 202);
}
