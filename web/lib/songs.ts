// Upload pipeline: original audio → loudness normalize → 13 keys → (R2) → ready.
import fs from 'node:fs';
import path from 'node:path';
import { probeDuration, renderKeys, songDir } from './processing';
import { uploadSongFolder } from './r2';
import { patchSong } from './store';

const running = new Set<string>();

/** Fire-and-forget from the upload route. A real deployment would put this on a job queue. */
export function processSongInBackground(songId: string, mrPath: string, guidePath?: string) {
  if (running.has(songId)) return;
  running.add(songId);
  (async () => {
    try {
      const dir = songDir(songId);
      const durationSec = await probeDuration(mrPath);
      if (durationSec > 15 * 60) throw new Error('15분이 넘는 곡은 올릴 수 없습니다.');
      const keys = await renderKeys(mrPath, dir, 'mr');
      if (guidePath) await renderKeys(guidePath, dir, 'guide');
      await uploadSongFolder(dir, songId);
      await patchSong(songId, { status: 'ready', keys, durationSec, hasGuide: !!guidePath });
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
