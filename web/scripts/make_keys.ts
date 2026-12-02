// Render 13 keys for every demo song produced by render_demo_mr.py and register it in the catalog.
// Run: node --experimental-strip-types scripts/make_keys.ts   (or: npm run media:demo)
import fs from 'node:fs';
import path from 'node:path';
import { MEDIA_DIR, renderKeys } from '../lib/processing.ts';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const songsRoot = path.join(MEDIA_DIR, 'songs');

type Seed = { titles?: Record<string, string>; id: string; title: string; creatorName: string; rights: string; lang?: string; source: string; durationSec: number; lyrics: unknown[]; example: boolean; melody?: unknown[]; parts?: Record<string, unknown[]>; doPc?: number };

const db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {};
db.songs ||= []; db.creators ||= []; db.ledger ||= []; db.subscriptions ||= []; db.plays ||= {};

const only = new Set(process.argv.slice(2)); // ids to (re)render; none = all
for (const id of fs.readdirSync(songsRoot)) {
  if (only.size && !only.has(id)) continue;
  const dir = path.join(songsRoot, id);
  const seedFile = path.join(dir, 'seed.json');
  if (!fs.existsSync(seedFile)) continue;
  const seed: Seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  const t = Date.now();
  // REGISTER_ONLY=1: refresh the catalog entry (lyrics, titles) without re-rendering audio that is already there
  const have = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].filter(k => fs.existsSync(path.join(dir, `mr_k${k}.m4a`)));
  let keys = have;
  if (!process.env.REGISTER_ONLY || have.length < 13) {
    keys = await renderKeys(path.join(dir, 'mr_src.wav'), dir, 'mr');
    await renderKeys(path.join(dir, 'guide_src.wav'), dir, 'guide');
    // harmony parts: key 0 only; other keys/tempos are rendered on first request by the media route
    for (const part of Object.keys(seed.parts ?? {})) {
      const src = path.join(dir, `${part}_src.wav`);
      if (fs.existsSync(src)) await renderKeys(src, dir, part, [0]);
    }
  }
  let creator = db.creators.find((c: { name: string }) => c.name === seed.creatorName);
  if (!creator) {
    creator = { id: `cr_${id.replace(/[^a-z0-9]/g, '').slice(0, 10)}${db.creators.length}`, name: seed.creatorName, payoutMethod: null, createdAt: new Date().toISOString() };
    db.creators.push(creator);
  }
  const song = {
    id, title: seed.title, creatorId: creator.id, creatorName: seed.creatorName, rights: seed.rights, source: seed.source,
    status: 'ready', keys, hasGuide: true, durationSec: seed.durationSec, lyrics: seed.lyrics, lang: seed.lang ?? 'en', example: seed.example,
    melody: seed.melody ?? [], parts: seed.parts ?? {}, doPc: seed.doPc ?? 0,
    createdAt: db.songs.find((s: { id: string }) => s.id === id)?.createdAt ?? new Date().toISOString(),
    // keep lyric tracks people added; demo tracks are refreshed by sync_tracks.ts
    tracks: db.songs.find((s: { id: string }) => s.id === id)?.tracks ?? [],
    titles: { ...(seed.titles ?? {}), ...(db.songs.find((s: { id: string }) => s.id === id)?.titles ?? {}) },
  };
  const i = db.songs.findIndex((s: { id: string }) => s.id === id);
  if (i >= 0) db.songs[i] = song; else db.songs.push(song);
  console.log(`${id}: ${keys.length} keys in ${((Date.now() - t) / 1000).toFixed(1)}s`);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1));
console.log(`catalog: ${db.songs.length} songs → ${DB_FILE}`);
