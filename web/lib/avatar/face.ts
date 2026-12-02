// Opt-in camera face tracking with MediaPipe Face Landmarker, entirely in the browser.
// Only a handful of numbers (jaw open, blinks, head angles) leave this module; the video
// frames are never drawn into the stream, stored, or sent anywhere.
import type { FaceSignals } from './driver';

export const FACE_ASSET_BASE = (process.env.NEXT_PUBLIC_FACE_ASSET_BASE || '/vendor/mediapipe').replace(/\/$/, '');

export type FaceTracker = { read: () => FaceSignals | null; stop: () => void };

export async function startFaceTracker(): Promise<FaceTracker> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.srcObject = stream;
  await video.play();
  let landmarker: Landmarker | null = null;
  try {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(`${FACE_ASSET_BASE}/wasm`);
    landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${FACE_ASSET_BASE}/face_landmarker.task`, delegate: 'GPU' },
      runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    }) as unknown as Landmarker;
  } catch (e) {
    stream.getTracks().forEach(t => t.stop());
    throw e;
  }
  let last: FaceSignals | null = null;
  let lastTs = -1;
  return {
    read() {
      if (!landmarker || video.readyState < 2) return last;
      const ts = performance.now();
      if (ts - lastTs < 30) return last; // ~30 fps is plenty
      lastTs = ts;
      const r = landmarker.detectForVideo(video, ts);
      const bs = r.faceBlendshapes?.[0]?.categories;
      if (!bs) { last = null; return null }
      const get = (n: string) => bs.find(c => c.categoryName === n)?.score ?? 0;
      const m = r.facialTransformationMatrixes?.[0]?.data;
      // rotation from the 4x4 column-major matrix
      const yaw = m ? Math.asin(Math.max(-1, Math.min(1, -m[2]))) / 0.6 : 0;
      const roll = m ? Math.atan2(m[1], m[0]) / 0.6 : 0;
      last = { jaw: get('jawOpen'), blinkL: get('eyeBlinkLeft'), blinkR: get('eyeBlinkRight'), yaw: -yaw, roll: -roll, smile: (get('mouthSmileLeft') + get('mouthSmileRight')) / 2 };
      return last;
    },
    stop() {
      try { landmarker?.close() } catch { /* ok */ }
      stream.getTracks().forEach(t => t.stop());
      video.srcObject = null;
    },
  };
}

type Landmarker = { detectForVideo: (v: HTMLVideoElement, t: number) => FaceResult; close: () => void };
type FaceResult = {
  faceBlendshapes?: { categories: { categoryName: string; score: number }[] }[];
  facialTransformationMatrixes?: { data: number[] }[];
};
