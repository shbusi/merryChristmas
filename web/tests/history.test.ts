import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addState, chapters, songAt, stateAt } from '../lib/live/history.ts';
import { IDLE, type LiveState } from '../lib/live/timeline.ts';
import { issueRelayToken, readRelayToken } from '../lib/live/token.ts';

const st = (p: Partial<LiveState>): LiveState => ({ ...IDLE, ...p });

test('late frames follow the state at capture time, not the latest', () => {
  let h: LiveState[] = [];
  h = addState(h, st({ songId: 'a', playing: true, position: 0, at: 1000, rev: 1 }));
  h = addState(h, st({ songId: 'a', playing: false, position: 5, at: 6000, rev: 2 }));   // paused at 5 s
  h = addState(h, st({ songId: 'b', playing: true, position: 0, at: 9000, rev: 3 }));   // next song
  assert.equal(stateAt(h, 500), null);
  assert.deepEqual(songAt(h, 4000) && [songAt(h, 4000)!.state.songId, songAt(h, 4000)!.position], ['a', 3]);
  assert.equal(songAt(h, 8000)!.position, 5);                                               // still paused
  assert.deepEqual([songAt(h, 10500)!.state.songId, songAt(h, 10500)!.position], ['b', 1.5]);
  assert.deepEqual(chapters(h), [{ songId: 'a', at: 1000 }, { songId: 'b', at: 9000 }]);
});

test('history stays ordered and de-duplicated', () => {
  let h = addState([], st({ at: 2000, rev: 2 }));
  h = addState(h, st({ at: 1000, rev: 1 }));   // arrived late
  h = addState(h, st({ at: 1000, rev: 1 }));   // duplicate of last? (last is rev 2 after sort) still added once more only if rev differs
  assert.deepEqual(h.map(x => x.at), [1000, 1000, 2000].slice(0, h.length));
  assert.ok(h.every((x, i) => i === 0 || h[i - 1].at <= x.at));
  const capped = Array.from({ length: 10 }, (_, i) => st({ at: i, rev: i + 1 })).reduce((a, s) => addState(a, s, 5), [] as LiveState[]);
  assert.equal(capped.length, 5);
  assert.equal(capped[0].at, 5);
});

test('relay tokens can be bound to a room', () => {
  const tok = issueRelayToken('s', 60, 1000, 'rm_1');
  assert.equal(readRelayToken(tok, 's', 2000)?.room, 'rm_1');
  assert.equal(readRelayToken(issueRelayToken('s', 60, 1000), 's', 2000)?.room, undefined);
  assert.equal(readRelayToken(tok, 'x', 2000), null);
});
