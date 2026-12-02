// Cloudflare R2 (S3-compatible). Used only when R2_* env vars are set;
// otherwise media is served from MEDIA_DIR by app/media/[...path]/route.ts.
import fs from 'node:fs';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config, r2Enabled } from './config';

let client: S3Client | null = null;
function s3() {
  if (!client) {
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${config.r2.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: config.r2.accessKeyId!, secretAccessKey: config.r2.secretAccessKey! },
    });
  }
  return client;
}

const TYPES: Record<string, string> = { '.m4a': 'audio/mp4', '.json': 'application/json' };

/** Upload the browser-facing files of a song folder (rendered keys only, not sources). */
export async function uploadSongFolder(localDir: string, songId: string): Promise<number> {
  if (!r2Enabled()) return 0;
  const files = fs.readdirSync(localDir).filter(f => f.endsWith('.m4a'));
  for (const f of files) {
    await s3().send(new PutObjectCommand({
      Bucket: config.r2.bucket,
      Key: `songs/${songId}/${f}`,
      Body: fs.readFileSync(path.join(localDir, f)),
      ContentType: TYPES[path.extname(f)] ?? 'application/octet-stream',
      // Each key file is immutable once rendered; a re-upload gets a new song id.
      CacheControl: 'public, max-age=31536000, immutable',
    }));
  }
  return files.length;
}
