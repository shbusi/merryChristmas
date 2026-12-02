// Load demo lyric tracks from content/tracks/<songId>/<lang>.<translation|sing>.txt into the catalog.
// Each file is validated exactly like a user upload (line counts, syllable counts, rights).
// Run: node --experimental-strip-types scripts/sync_tracks.ts   (part of npm run media:demo)
import fs from 'node:fs';
import path from 'node:path';
import { buildTrack, TrackError } from '../lib/track-input.ts';

const ROOT = process.cwd();
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const TRACKS = path.join(ROOT, 'content', 'tracks');
const SCORES = path.join(ROOT, 'content', 'scores');

const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
let problems = 0;

for (const song of db.songs) {
  const score = path.join(SCORES, `${song.id}.txt`);
  if (fs.existsSync(score)) {
    const lang = /^lang:\s*(\S+)/m.exec(fs.readFileSync(score, 'utf8'))?.[1];
    if (lang) song.lang = lang;
  }
  song.lang ||= 'en';
  const dir = path.join(TRACKS, song.id);
  if (!fs.existsSync(dir)) continue;
  // Demo tracks are rebuilt from files each time; user-added tracks are kept.
  song.tracks = (song.tracks ?? []).filter((t: { example?: boolean }) => !t.example);
  song.titles = {};
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort()) {
    const m = /^([\w-]+)\.(translation|sing)\.txt$/.exec(file);
    if (!m) continue;
    const [head, body] = fs.readFileSync(path.join(dir, file), 'utf8').split(/^---$/m);
    const meta = Object.fromEntries(head.trim().split('\n').map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }));
    try {
      const track = buildTrack(
        { lang: m[1], kind: m[2], title: meta.title, text: body.trim(), rights: meta.rights, attest: true },
        song,
        { id: `demo-${song.id}-${m[1]}-${m[2]}`, by: meta.by ?? 'Chanyang Room', now: new Date().toISOString() },
      );
      song.tracks.push({ ...track, example: true });
      if (track.title) song.titles[track.lang] = track.title;
    } catch (e) {
      problems++;
      console.error(`✗ ${song.id}/${file}: ${e instanceof TrackError ? `${e.code} ${JSON.stringify(e.vars)}` : e}`);
    }
  }
  console.log(`${song.id} (${song.lang}): ${song.tracks.length} tracks · ${song.tracks.map((t: { lang: string; kind: string }) => `${t.lang}/${t.kind[0]}`).join(' ')}`);
}

fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1));
if (problems) { console.error(`${problems} track file(s) rejected`); process.exit(1) }
