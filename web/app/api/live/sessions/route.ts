import { createSession } from '@/lib/live/hub';
import { json } from '@/lib/http';

// Anyone may open a session; only the holder of controlToken can drive it.
export async function POST() {
  return json(createSession(), 201);
}
