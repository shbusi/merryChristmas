// Cloudflare Stream Live: one live input per room. The relay pushes RTMPS to it and viewers play
// Cloudflare's HLS. Used only when CF_STREAM_ACCOUNT_ID + CF_STREAM_TOKEN are set (token needs
// "Stream:Edit"); otherwise rooms use the relay's own HLS output.
const acct = () => process.env.CF_STREAM_ACCOUNT_ID?.trim();
const token = () => process.env.CF_STREAM_TOKEN?.trim();
export const cfStreamEnabled = () => !!(acct() && token());

export async function createLiveInput(name: string): Promise<{ uid: string; rtmps: string; key: string; playback: string }> {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct()}/stream/live_inputs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ meta: { name }, recording: { mode: 'automatic', timeoutSeconds: 30 } }),
  });
  const j = await r.json() as { success: boolean; result?: { uid: string; rtmps: { url: string; streamKey: string } } };
  if (!r.ok || !j.success || !j.result) throw new Error(`Cloudflare Stream live input failed (${r.status})`);
  const sub = process.env.CF_STREAM_CUSTOMER_SUBDOMAIN?.trim(); // e.g. customer-abc123.cloudflarestream.com
  const playback = sub ? `https://${sub}/${j.result.uid}/manifest/video.m3u8` : `https://videodelivery.net/${j.result.uid}/manifest/video.m3u8`;
  return { uid: j.result.uid, rtmps: j.result.rtmps.url, key: j.result.rtmps.streamKey, playback };
}
