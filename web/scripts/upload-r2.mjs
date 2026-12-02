// Upload every rendered key file (songs/*/*.m4a) under MEDIA_DIR to Cloudflare R2.
// Needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
// Run: node --env-file=.env.local scripts/upload-r2.mjs
import fs from 'node:fs';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
  console.error('R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET must be set');
  process.exit(1);
}
const media = process.env.MEDIA_DIR || path.join(process.cwd(), '.data', 'media');
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

let n = 0;
for (const id of fs.readdirSync(path.join(media, 'songs'))) {
  const dir = path.join(media, 'songs', id);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.m4a'))) {
    await s3.send(new PutObjectCommand({
      Bucket: R2_BUCKET, Key: `songs/${id}/${f}`, Body: fs.readFileSync(path.join(dir, f)),
      ContentType: 'audio/mp4', CacheControl: 'public, max-age=31536000, immutable',
    }));
    n++;
  }
  console.log(`${id}: uploaded`);
}
console.log(`${n} files → r2://${R2_BUCKET}/songs/`);
