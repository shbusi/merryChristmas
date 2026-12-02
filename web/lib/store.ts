// Minimal JSON-file database for the MVP (single server process).
// Swap for Postgres (e.g. Supabase) before running more than one instance:
// every function here maps to one table and keeps the same signature.
import type { SongLink } from './links';
import type { PracticeRecord } from './practice';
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
  links?: SongLink[];      // sheet music / related books, shown under the player
  example?: boolean;       // seeded demo content
  createdAt: string;
};
export type User = {
  id: string;
  email: string;               // lower-cased
  name: string;
  creatorId?: string;          // the creator profile this account owns
  churchId?: string;           // church the user belongs to
  banned?: boolean;            // platform ban (operators): no chat, uploads or hosting
  keys?: Record<string, number>; // my saved key per song
  range?: { lo: number; hi: number }; // my comfortable range (MIDI), from the key coach
  createdAt: string;
};
export type SetItem = { songId: string; key: number; note?: string };
/** A worship order (콘티): songs in order, each with its key. Belongs to a church. */
export type Setlist = { id: string; churchId: string; ownerId: string; title: string; date?: string; items: SetItem[]; createdAt: string; updatedAt: string };
export type Church = { id: string; name: string; ownerId: string; inviteCode: string; memberIds: string[]; createdAt: string };
export type AuthSession = { id: string; userId: string; expiresAt: number; createdAt: string };
export type LoginToken = { hash: string; email: string; name?: string; next?: string; expiresAt: number; usedAt?: number };
export type Creator = {
  id: string;
  name: string;
  ownerId?: string;            // user who may change payout details (unset for seeded demo creators)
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
  ownerType?: 'user' | 'church'; // who the subscription belongs to
  ownerId?: string;
  createdAt: string;
};
export type ChatMsg = {
  id: string; userId: string; name: string; text: string; at: number;
  hidden?: 'host' | 'reports' | 'admin';   // hidden messages stay for the record but aren't shown
  reports: string[];                         // reporter user ids
};
export type Reaction = 'amen' | 'hallelujah' | 'heart' | 'peace';
export type Report = { id: string; roomId: string; msgId: string; reporterId: string; reason: string; at: number; status: 'open' | 'dismissed' | 'removed' };
export type Room = {
  id: string;
  title: string;
  hostUserId?: string;          // who opened it (signed-in users)
  churchId?: string;            // shown on the church's channel page
  scheduledAt?: string;         // planned start (ISO), for scheduled rooms
  chat?: ChatMsg[];
  reactions?: Partial<Record<Reaction, number>>;
  mutedUserIds?: string[];      // can't chat in this room
  chatMode?: 'open' | 'slow' | 'off';
  visibility: 'public' | 'invite';
  inviteKey?: string;          // required to watch an invite-only room
  sessionId: string;           // live session that drives lyrics ('' until a scheduled room goes live)
  status: 'ready' | 'live' | 'ended';
  provider: 'local' | 'cloudflare';
  cf?: { uid: string; rtmps: string; key: string; playback: string };
  history: LiveState[];        // every published state, for late viewers and replays
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
};
type DB = {
  setlists: Setlist[];
  practice: PracticeRecord[];
  reports: Report[];
  users: User[];
  churches: Church[];
  authSessions: AuthSession[];
  loginTokens: LoginToken[];
  rooms: Room[];
  songs: Song[];
  creators: Creator[];
  ledger: LedgerEntry[];
  subscriptions: Subscription[];
  plays: Record<string, Record<string, number>>; // month -> songId -> count
};

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), '.data');
const FILE = path.join(DATA_DIR, 'db.json');
const empty = (): DB => ({ setlists: [], practice: [], reports: [], users: [], churches: [], authSessions: [], loginTokens: [], rooms: [], songs: [], creators: [], ledger: [], subscriptions: [], plays: {} });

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
/** The signed-in user's creator profile (created on first upload). */
export const creatorForUser = (userId: string, name: string) => mutate(db => {
  const u = db.users.find(x => x.id === userId);
  if (!u) throw new Error('user not found');
  let c = u.creatorId ? db.creators.find(x => x.id === u.creatorId) : undefined;
  if (!c) {
    c = { id: newId('cr'), name: name.slice(0, 80), ownerId: userId, payoutMethod: null, createdAt: new Date().toISOString() };
    db.creators.push(c);
    u.creatorId = c.id;
  }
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

// accounts
export const getUser = (id: string) => load().users.find(u => u.id === id);
export const findUserByEmail = (email: string) => load().users.find(u => u.email === email.toLowerCase());
export const upsertUserByEmail = (email: string, name?: string) => mutate(db => {
  const e = email.toLowerCase();
  let u = db.users.find(x => x.email === e);
  if (!u) { u = { id: newId('u'), email: e, name: (name || e.split('@')[0]).slice(0, 60), createdAt: new Date().toISOString() }; db.users.push(u) }
  return u;
});
export const patchUser = (id: string, patch: Partial<Pick<User, 'name' | 'creatorId' | 'churchId' | 'banned' | 'range'>>) => mutate(db => {
  const u = db.users.find(x => x.id === id);
  if (!u) throw new Error('user not found');
  Object.assign(u, patch);
  return u;
});
export const saveLoginToken = (t: LoginToken) => mutate(db => {
  const now = Date.now();
  db.loginTokens = db.loginTokens.filter(x => x.expiresAt > now && !x.usedAt);
  db.loginTokens.push(t);
  return t;
});
/** Single use: marks the token used and returns it, or null if unknown / expired / already used. */
export const consumeLoginToken = (hash: string) => mutate(db => {
  const t = db.loginTokens.find(x => x.hash === hash);
  if (!t || t.usedAt || t.expiresAt < Date.now()) return null;
  t.usedAt = Date.now();
  return { ...t };
});
export const recentLoginTokens = (email: string, sinceMs: number) => load().loginTokens.filter(t => t.email === email.toLowerCase() && t.expiresAt - 15 * 60_000 > sinceMs).length;
export const createAuthSession = (s: AuthSession) => mutate(db => {
  const now = Date.now();
  db.authSessions = db.authSessions.filter(x => x.expiresAt > now);
  db.authSessions.push(s);
  return s;
});
export const getAuthSession = (id: string) => load().authSessions.find(s => s.id === id && s.expiresAt > Date.now());
export const deleteAuthSession = (id: string) => mutate(db => { db.authSessions = db.authSessions.filter(s => s.id !== id) });

// churches
export const getChurch = (id: string) => load().churches.find(c => c.id === id);
export const findChurchByInvite = (code: string) => load().churches.find(c => c.inviteCode === code);
export const createChurch = (c: Church) => mutate(db => {
  db.churches.push(c);
  const u = db.users.find(x => x.id === c.ownerId);
  if (u) u.churchId = c.id;
  return c;
});
export const joinChurch = (churchId: string, userId: string) => mutate(db => {
  const c = db.churches.find(x => x.id === churchId);
  const u = db.users.find(x => x.id === userId);
  if (!c || !u) throw new Error('not found');
  if (!c.memberIds.includes(userId)) c.memberIds.push(userId);
  u.churchId = c.id;
  return c;
});
export const activeSubscriptionsFor = (ownerType: 'user' | 'church', ownerId: string) =>
  load().subscriptions.filter(s => s.status === 'active' && s.ownerType === ownerType && s.ownerId === ownerId);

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

// chat & moderation
export const addChat = (roomId: string, m: ChatMsg) => mutate(db => {
  const r = db.rooms.find(x => x.id === roomId);
  if (!r) throw new Error('room not found');
  (r.chat ||= []).push(m);
  if (r.chat.length > 5000) r.chat.splice(0, r.chat.length - 5000);
  return m;
});
export const hideChat = (roomId: string, msgId: string, why: NonNullable<ChatMsg['hidden']> | null) => mutate(db => {
  const m = db.rooms.find(x => x.id === roomId)?.chat?.find(x => x.id === msgId);
  if (!m) return null;
  if (why) m.hidden = why; else delete m.hidden;
  return m;
});
/** Record a report once per reporter; returns the message and its report count. */
export const reportChat = (roomId: string, msgId: string, reporterId: string, reason: string) => mutate(db => {
  const m = db.rooms.find(x => x.id === roomId)?.chat?.find(x => x.id === msgId);
  if (!m) return null;
  if (!m.reports.includes(reporterId)) {
    m.reports.push(reporterId);
    db.reports.push({ id: newId('rp'), roomId, msgId, reporterId, reason: reason.slice(0, 200), at: Date.now(), status: 'open' });
  }
  return m;
});
export const listReports = (status?: Report['status']) => load().reports.filter(r => !status || r.status === status);
export const setReportsStatus = (msgId: string, status: Report['status']) => mutate(db => { for (const r of db.reports) if (r.msgId === msgId) r.status = status });
export const addReaction = (roomId: string, kind: Reaction) => mutate(db => {
  const r = db.rooms.find(x => x.id === roomId);
  if (!r) return 0;
  r.reactions ||= {};
  r.reactions[kind] = (r.reactions[kind] ?? 0) + 1;
  return r.reactions[kind]!;
});

// subscriptions
export const upsertSubscription = (s: Omit<Subscription, 'id' | 'createdAt'>) => mutate(db => {
  const ex = db.subscriptions.find(x => x.provider === s.provider && x.externalId === s.externalId);
  if (ex) { Object.assign(ex, s); return ex }
  const sub: Subscription = { ...s, id: newId('sub'), createdAt: new Date().toISOString() };
  db.subscriptions.push(sub);
  return sub;
});
export const listSubscriptions = () => [...load().subscriptions];
export const deleteRoom = (id: string) => mutate(db => { db.rooms = db.rooms.filter(r => r.id !== id) });
export const churchMemberCount = (churchId: string) => load().users.filter(u => u.churchId === churchId).length;

// my keys
export const setUserKey = (userId: string, songId: string, key: number | null) => mutate(db => {
  const u = db.users.find(x => x.id === userId);
  if (!u) throw new Error('user not found');
  u.keys ||= {};
  if (key === null) delete u.keys[songId]; else u.keys[songId] = key;
});

// setlists
export const listSetlists = (churchId: string) => load().setlists.filter(s => s.churchId === churchId).sort((a, b) => (b.date ?? b.updatedAt).localeCompare(a.date ?? a.updatedAt));
export const getSetlist = (id: string) => load().setlists.find(s => s.id === id);
export const createSetlist = (s: Setlist) => mutate(db => { db.setlists.push(s); return s });
export const patchSetlist = (id: string, patch: Partial<Pick<Setlist, 'title' | 'date' | 'items'>>) => mutate(db => {
  const s = db.setlists.find(x => x.id === id);
  if (!s) throw new Error('setlist not found');
  Object.assign(s, patch, { updatedAt: new Date().toISOString() });
  return s;
});
export const deleteSetlist = (id: string) => mutate(db => { db.setlists = db.setlists.filter(s => s.id !== id) });

// practice records: one row per user / day / song
export const addPractice = (userId: string, day: string, songId: string, seconds: number, score: number | null) => mutate(db => {
  let r = db.practice.find(x => x.userId === userId && x.day === day && x.songId === songId);
  if (!r) { r = { userId, day, songId, seconds: 0, scoreSum: 0, scoreN: 0, best: 0 }; db.practice.push(r) }
  r.seconds += seconds;
  if (score !== null) { r.scoreSum += score; r.scoreN += 1; r.best = Math.max(r.best, score) }
  return r;
});
export const practiceOf = (userId: string) => load().practice.filter(r => r.userId === userId);
