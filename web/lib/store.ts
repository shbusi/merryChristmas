// Minimal JSON-file database for the MVP (single server process).
// Swap for Postgres (e.g. Supabase) before running more than one instance:
// every function here maps to one table and keeps the same signature.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { LyricLine } from './lyrics';
import type { LedgerEntry } from './payouts';
import type { LyricTrack } from './tracks';
import type { Note } from './music/notes';
import type { LiveState } from './live/timeline';

export type Rights = 'pd' | 'original';
export type Song = {
  id: string;
  title: string;
  creatorId: string;
  creatorName: string;
  rights: Rights;
  source: string;
  status: 'processing' | 'ready' | 'failed';
  error?: string;
  keys: number[];          // rendered key shifts available, e.g. -6..6
  hasGuide: boolean;
  durationSec: number;
  lyrics: LyricLine[];
  lang: string;            // language of `lyrics` (a locale code)
  titles?: Record<string, string>; // title per language, from tracks
  tracks?: LyricTrack[];   // other-language lyrics on the same MR
  melody?: Note[];         // sung melody at key 0 (from the score, MIDI, or extracted from the guide)
  doPc?: number;           // pitch class of 'do' at key 0 (for solfège / numbered notation)
  parts?: Record<string, Note[]>; // harmony guides: alto / tenor / bass (audio stem has the same name)
  example?: boolean;       // seeded demo content
  createdAt: string;
};
export type Creator = {
  id: string;
  name: string;
  payoutMethod: 'stripe' | 'paypal' | null;
  stripeAccountId?: string;
  paypalEmail?: string;
  createdAt: string;
};
export type Subscription = {
  id: string;
  provider: 'stripe' | 'paypal' | 'demo';
  externalId: string;
  plan: 'personal' | 'church';
  status: 'active' | 'canceled';
  createdAt: string;
};
export type Room = {
  id: string;
  title: string;
  visibility: 'public' | 'invite';
  inviteKey?: string;          // required to watch an invite-only room
  sessionId: string;           // live session that drives lyrics (control token = the session's)
  status: 'ready' | 'live' | 'ended';
  provider: 'local' | 'cloudflare';
  cf?: { uid: string; rtmps: string; key: string; playback: string };
  history: LiveState[];        // every published state, for late viewers and replays
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
};
type DB = {
  rooms: Room[];
  songs: Song[];
  creators: Creator[];
  ledger: LedgerEntry[];
  subscriptions: Subscription[];
  plays: Record<string, Record<string, number>>; // month -> songId -> count
};

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), '.data');
const FILE = path.join(DATA_DIR, 'db.json');
const empty = (): DB => ({ rooms: [], songs: [], creators: [], ledger: [], subscriptions: [], plays: {} });

let cache: DB | null = null;
let queue: Promise<unknown> = Promise.resolve();

function load(): DB {
  if (cache) return cache;
  try { cache = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) } } catch { cache = empty() }
  return cache!;
}
function save(db: DB) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, FILE);
}
/** Serialize writes so concurrent requests can't interleave read-modify-write. */
function mutate<T>(fn: (db: DB) => T): Promise<T> {
  const run = queue.then(() => { const db = load(); const r = fn(db); save(db); return r });
  queue = run.catch(() => {});
  return run;
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
export const monthOf = (d = new Date()) => d.toISOString().slice(0, 7);

// songs
export const listSongs = (opts: { includeAll?: boolean } = {}) =>
  load().songs.filter(s => opts.includeAll || s.status === 'ready').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export const getSong = (id: string) => load().songs.find(s => s.id === id);
export const upsertSong = (song: Song) => mutate(db => {
  const i = db.songs.findIndex(s => s.id === song.id);
  if (i >= 0) db.songs[i] = song; else db.songs.push(song);
  return song;
});
export const patchSong = (id: string, patch: Partial<Song>) => mutate(db => {
  const s = db.songs.find(x => x.id === id);
  if (!s) throw new Error(`song ${id} not found`);
  Object.assign(s, patch);
  return s;
});

/** Add a lyric track to an existing song (other languages on the same MR). */
export const addTrack = (songId: string, track: LyricTrack) => mutate(db => {
  const s = db.songs.find(x => x.id === songId);
  if (!s) throw new Error('song not found');
  (s.tracks ||= []).push(track);
  if (track.title) (s.titles ||= {})[track.lang] = track.title;
  return track;
});

// plays
export const recordPlay = (songId: string, month = monthOf()) => mutate(db => {
  const m = (db.plays[month] ||= {});
  m[songId] = (m[songId] ?? 0) + 1;
  return m[songId];
});
export const playsFor = (month: string) => ({ ...(load().plays[month] ?? {}) });
export const totalPlays = (songId: string) => Object.values(load().plays).reduce((a, m) => a + (m[songId] ?? 0), 0);

// creators
export const listCreators = () => [...load().creators];
export const getCreator = (id: string) => load().creators.find(c => c.id === id);
export const findCreatorByName = (name: string) => load().creators.find(c => c.name === name);
export const ensureCreator = (name: string) => mutate(db => {
  let c = db.creators.find(x => x.name === name);
  if (!c) { c = { id: newId('cr'), name, payoutMethod: null, createdAt: new Date().toISOString() }; db.creators.push(c) }
  return c;
});
export const patchCreator = (id: string, patch: Partial<Creator>) => mutate(db => {
  const c = db.creators.find(x => x.id === id);
  if (!c) throw new Error('creator not found');
  Object.assign(c, patch);
  return c;
});

// ledger
export const listLedger = () => [...load().ledger];
/** Idempotent on (provider, externalId, type): webhook retries don't double-count. */
export const addLedger = (e: Omit<LedgerEntry, 'id' | 'createdAt'>) => mutate(db => {
  const dup = db.ledger.find(x => x.provider === e.provider && x.externalId === e.externalId && x.type === e.type && x.creatorId === e.creatorId);
  if (dup) return { entry: dup, created: false };
  const entry: LedgerEntry = { ...e, id: newId('le'), createdAt: new Date().toISOString() };
  db.ledger.push(entry);
  return { entry, created: true };
});
export const patchLedger = (id: string, patch: Partial<LedgerEntry>) => mutate(db => {
  const e = db.ledger.find(x => x.id === id);
  if (e) Object.assign(e, patch);
  return e;
});

// live rooms
export const getRoom = (id: string) => load().rooms.find(r => r.id === id);
export const listRooms = (status?: Room['status']) => load().rooms.filter(r => !status || r.status === status).sort((a, b) => (b.startedAt ?? b.createdAt).localeCompare(a.startedAt ?? a.createdAt));
export const createRoom = (r: Room) => mutate(db => { db.rooms.push(r); return r });
export const patchRoom = (id: string, patch: Partial<Room>) => mutate(db => {
  const r = db.rooms.find(x => x.id === id);
  if (!r) throw new Error('room not found');
  Object.assign(r, patch);
  return r;
});
/** Keep the session's state history on its open room (capped; heartbeats included for drift-free replays). */
export const appendRoomHistory = (sessionId: string, state: LiveState) => {
  const r = load().rooms.find(x => x.sessionId === sessionId && x.status !== 'ended');
  if (!r) return Promise.resolve(null);
  return mutate(() => {
    r.history.push(state);
    if (r.history.length > 6000) r.history.splice(0, r.history.length - 6000);
    return r.id;
  });
};

// subscriptions
export const upsertSubscription = (s: Omit<Subscription, 'id' | 'createdAt'>) => mutate(db => {
  const ex = db.subscriptions.find(x => x.provider === s.provider && x.externalId === s.externalId);
  if (ex) { Object.assign(ex, s); return ex }
  const sub: Subscription = { ...s, id: newId('sub'), createdAt: new Date().toISOString() };
  db.subscriptions.push(sub);
  return sub;
});
export const listSubscriptions = () => [...load().subscriptions];
