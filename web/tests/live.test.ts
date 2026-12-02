import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockOffset, needsResync, positionAt, IDLE } from '../lib/live/timeline.ts';
import { ingestUrl, isPrivateHost, maskKey } from '../lib/live/destinations.ts';
import { issueRelayToken, verifyRelayToken } from '../lib/live/token.ts';
import { wipe, wipeWidth } from '../lib/live/canvas.ts';
import { parseLrc } from '../lib/lyrics.ts';

test('positionAt advances only while playing', () => {
  const s = { ...IDLE, songId: 'x', playing: true, position: 10, at: 1_000 };
  assert.equal(positionAt(s, 3_500), 12.5);
  assert.equal(positionAt({ ...s, playing: false }, 3_500), 10);
  assert.equal(positionAt(s, 500), 10); // never runs backwards
  assert.equal(positionAt({ ...s, rate: 0.8 }, 3_500), 12); // slowed practice: 2.5 s real = 2 s of song
});

test('clockOffset picks the lowest-RTT sample', () => {
  const off = clockOffset([
    { sent: 0, received: 400, server: 10_300 },   // noisy
    { sent: 1000, received: 1020, server: 11_010 }, // rtt 20 → offset 10_000
  ]);
  assert.equal(off, 10_000);
  assert.ok(needsResync(10, 10.2) && !needsResync(10, 10.05));
});

test('ingest URLs per platform; custom only when allowed and public', () => {
  assert.equal(ingestUrl({ platform: 'youtube', key: 'abcd-1234-efgh' }, false), 'rtmp://a.rtmp.youtube.com/live2/abcd-1234-efgh');
  assert.equal(ingestUrl({ platform: 'twitch', key: 'live_123_abc' }, false), 'rtmp://live.twitch.tv/app/live_123_abc');
  assert.match(ingestUrl({ platform: 'facebook', key: 'FB-123-0-Ab' }, false), /^rtmps:\/\/live-api-s\.facebook\.com:443\/rtmp\/FB-123-0-Ab$/);
  assert.throws(() => ingestUrl({ platform: 'custom', key: 'k1234', url: 'rtmp://live.example.org/app' }, false));
  assert.equal(ingestUrl({ platform: 'custom', key: 'k1234', url: 'rtmp://live.example.org/app/' }, true), 'rtmp://live.example.org/app/k1234');
  assert.throws(() => ingestUrl({ platform: 'custom', key: 'k1234', url: 'http://x.org/app' }, true));
  assert.throws(() => ingestUrl({ platform: 'custom', key: 'k1234', url: 'rtmp://192.168.0.5/app' }, true));
  assert.throws(() => ingestUrl({ platform: 'youtube', key: 'bad key|-f' }, false)); // no injection into the tee spec
  assert.ok(isPrivateHost('127.0.0.1') && isPrivateHost('localhost') && isPrivateHost('[::1]') && !isPrivateHost('8.8.8.8'));
  assert.equal(maskKey('rtmp://a.rtmp.youtube.com/live2/abcd-1234-efgh'), 'rtmp://a.rtmp.youtube.com/live2/abcd••••');
});

test('relay tokens: valid, tampered, expired', () => {
  const t = issueRelayToken('s3cret', 60, 1_000);
  assert.ok(verifyRelayToken(t, 's3cret', 2_000));
  assert.ok(!verifyRelayToken(t, 'other', 2_000));
  assert.ok(!verifyRelayToken(t.slice(0, -2) + 'xx', 's3cret', 2_000));
  assert.ok(!verifyRelayToken(t, 's3cret', 1_000 + 61_000));
});

test('karaoke wipe position', () => {
  const [l] = parseLrc('[00:01.00]<00:01.00>a <00:02.00>b <00:04.00>c<00:05.00>');
  assert.deepEqual(wipe(l, 0.5), { idx: -1, frac: 0 });
  assert.deepEqual(wipe(l, 3), { idx: 1, frac: 0.5 });
  assert.deepEqual(wipe(l, 9), { idx: 3, frac: 0 });
  // widths include trailing spaces; fraction uses text width only
  assert.equal(wipeWidth([20, 20, 10], [10, 10, 10], { idx: 1, frac: 0.5 }), 25);
  assert.equal(wipeWidth([20, 20, 10], [10, 10, 10], { idx: 3, frac: 0 }), 50);
});
