// Self-host the MediaPipe face tracking runtime + model so camera avatars work without
// third-party requests. Run once after install: npm run assets:avatar
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'public', 'vendor', 'mediapipe');
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
fs.mkdirSync(path.join(OUT, 'wasm'), { recursive: true });
const wasmSrc = path.join(process.cwd(), 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
for (const f of fs.readdirSync(wasmSrc)) fs.copyFileSync(path.join(wasmSrc, f), path.join(OUT, 'wasm', f));
const modelPath = path.join(OUT, 'face_landmarker.task');
if (!fs.existsSync(modelPath)) {
  const r = await fetch(MODEL);
  if (!r.ok) throw new Error(`model download failed: ${r.status}`);
  fs.writeFileSync(modelPath, Buffer.from(await r.arrayBuffer()));
}
console.log(`avatar assets → ${OUT} (${fs.readdirSync(path.join(OUT, 'wasm')).length} wasm files, model ${(fs.statSync(modelPath).size / 1e6).toFixed(1)} MB)`);
