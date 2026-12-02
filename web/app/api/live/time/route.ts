// Server clock for NTP-style sync (see lib/live/timeline.ts clockOffset).
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ now: Date.now() }, { headers: { 'Cache-Control': 'no-store' } });
}
