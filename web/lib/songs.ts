// Upload pipeline: original audio → loudness normalize → 13 keys → (R2) → ready.
import fs from 'node:fs';
import path from 'node:path';
import { doPcOf, notesFromAudio, notesFromMidiFile } from './melody';
import { probeDuration, renderKeys, songDir } from './processing';
import { uploadSongFolder } from './r2';
import { patchSong } from './store';

const running = new Set<string>();

/** Fire-and-forget from the upload route. A real deployment would put this on a job queue. */
export function processSongInBackground(songId: string, mrPath: string, guidePath?: string, extra: { midiPath?: string; partPaths?: Record<string, string> } = {}) {
  if (running.has(songId)) return;
  running.add(songId);
  (async () => {
    try {
      const dir = songDir(songId);
      const durationSec = await probeDuration(mrPath);
      if (durationSec > 15 * 60) throw new Error('upload.tooLong');
      const keys = await renderKeys(mrPath, dir, 'mr');
      if (guidePath) await renderKeys(guidePath, dir, 'guide');
      // melody for the pitch roll: MIDI if given, else pitch-tracked from the guide melody
      const melody = extra.midiPath ? notesFromMidiFile(extra.midiPath) : guidePath ? await notesFromAudio(guidePath) : [];
      const parts: Record<string, Awaited<ReturnType<typeof notesFromAudio>>> = {};
      for (const [name, file] of Object.entries(extra.partPaths ?? {})) {
        await renderKeys(file, dir, name, [0]);
        parts[name] = await notesFromAudio(file);
      }
      await uploadSongFolder(dir, songId);
      await patchSong(songId, { status: 'ready', keys, durationSec, hasGuide: !!guidePath, melody, parts, doPc: doPcOf(melody) });
    } catch (e) {
      await patchSong(songId, { status: 'failed', error: e instanceof Error ? e.message : String(e) });
    } finally {
      running.delete(songId);
    }
  })();
}

export function saveUpload(songId: string, name: string, data: Buffer): string {
  const dir = songDir(songId);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
  const p = path.join(dir, `original${ext}`);
  fs.writeFileSync(p, data);
  return p;
}
