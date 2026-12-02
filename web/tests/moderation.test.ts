import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CHAT, checkChat, cleanChat, makePacer } from '../lib/moderation.ts';
import { canModerate, visibleChat } from '../lib/live/rooms.ts';
import { parseSchedule } from '../lib/live/schedule.ts';
import type { Room } from '../lib/store.ts';

test('chat text is cleaned and length-limited', () => {
  assert.equal(cleanChat('  아멘​   할렐루야 \n'), '아멘 할렐루야');
  assert.deepEqual(checkChat('   '), { ok: false, code: 'empty' });
  assert.equal(checkChat('가'.repeat(MAX_CHAT)).ok, true);
  assert.deepEqual(checkChat('가'.repeat(MAX_CHAT + 1)), { ok: false, code: 'long' });
  assert.equal(checkChat('🙏'.repeat(MAX_CHAT)).ok, true, 'counts characters, not UTF-16 units');
});

test('links are blocked, ordinary text with dots is not', () => {
  for (const s of ['go to https://x.co', 'www.scam', 'free gift at bit.ly/abc', 'visit prize.xyz now']) assert.deepEqual(checkChat(s), { ok: false, code: 'link' }, s);
  for (const s of ['John 3.16', 'Ps. 23 은혜', 'key of D. sing!', '1.5x faster']) assert.equal(checkChat(s).ok, true, s);
});

test('blocked words survive spacing and punctuation tricks', () => {
  const words = ['badword'];
  assert.deepEqual(checkChat('you b a d.w-o_r*d', words), { ok: false, code: 'word' });
  assert.deepEqual(checkChat('BADWORD!', words), { ok: false, code: 'word' });
  assert.equal(checkChat('a good word', words).ok, true);
  assert.equal(checkChat('anything', ['']).ok, true, 'empty entries are ignored');
});

test('pacer enforces a gap per key', () => {
  const pace = makePacer();
  assert.equal(pace('r:u1', 2000, 1000), 0);
  assert.equal(pace('r:u1', 2000, 2500), 500);
  assert.equal(pace('r:u2', 2000, 2500), 0, 'other users unaffected');
  assert.equal(pace('r:u1', 2000, 3000), 0);
  assert.equal(pace('r:u1', 10000, 4000), 9000, 'slow mode gap');
});

const room = (over: Partial<Room> = {}): Room => ({
  id: 'rm1', title: 't', visibility: 'public', sessionId: 's', status: 'live', provider: 'local', history: [], createdAt: '', hostUserId: 'host', ...over,
});

test('moderators: host, church owner, operators', () => {
  const r = room();
  assert.equal(canModerate(r, { id: 'host', email: 'h@x' }, false), true);
  assert.equal(canModerate(r, { id: 'own', email: 'o@x' }, false, 'own'), true);
  assert.equal(canModerate(r, { id: 'v', email: 'v@x' }, true), true);
  assert.equal(canModerate(r, { id: 'v', email: 'v@x' }, false, 'own'), false);
  assert.equal(canModerate(r, null, false), false);
});

test('viewers never see hidden messages or reporter ids', () => {
  const r = room({ chat: [
    { id: 'a', userId: 'u', name: 'A', text: 'hi', at: 1, reports: ['x'] },
    { id: 'b', userId: 'u', name: 'A', text: 'bad', at: 2, reports: ['x', 'y', 'z'], hidden: 'reports' },
    { id: 'c', userId: 'u', name: 'A', text: 'ok', at: 3, reports: [] },
  ] });
  const v = visibleChat(r);
  assert.deepEqual(v.map(m => m.id), ['a', 'c']);
  assert.ok(v.every(m => !('reports' in m)));
  assert.deepEqual(visibleChat(r, 1).map(m => m.id), ['c']);
});

test('schedule time must be a real, near-future date', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  assert.equal(parseSchedule('2026-12-06T10:30:00-08:00', now), '2026-12-06T18:30:00.000Z');
  assert.equal(parseSchedule('2026-12-02T11:58:00Z', now), '2026-12-02T11:58:00.000Z', '5 min grace');
  assert.equal(parseSchedule('2026-12-01T12:00:00Z', now), null);
  assert.equal(parseSchedule('2028-12-01T12:00:00Z', now), null);
  assert.equal(parseSchedule('next sunday', now), null);
  assert.equal(parseSchedule(undefined, now), null);
});
