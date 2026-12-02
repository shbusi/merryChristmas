import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AvatarDriver, levelToMouth, melodyMouth } from '../lib/avatar/driver.ts';
import { DEFAULT_LOOK, isLook } from '../lib/avatar/draw.ts';

test('mouth follows the melody: open on a note, closed between notes', () => {
  const notes = [{ t: 1, d: 0.5 }, { t: 2, d: 1 }];
  assert.equal(melodyMouth(notes, 0.5), 0);
  assert.ok(melodyMouth(notes, 1.2) > 0.5);
  assert.equal(melodyMouth(notes, 1.7), 0);
  assert.ok(melodyMouth(notes, 2.9) < melodyMouth(notes, 2.2)); // relaxes through a long note
});

test('mic level → mouth with a noise floor', () => {
  assert.equal(levelToMouth(0.005), 0);
  assert.ok(levelToMouth(0.06) > 0.3);
  assert.equal(levelToMouth(0.5), 1);
});

test('driver: face signals win; without them voice, then melody', () => {
  const d = new AvatarDriver();
  for (let i = 0; i < 20; i++) d.update(i * 16, null, { face: { jaw: 0.5, blinkL: 1, blinkR: 1, yaw: 0.4, roll: 0, smile: 0.2 } });
  assert.ok(d.pose.mouth > 0.7 && d.pose.blink > 0.9 && d.pose.yaw > 0.3);
  const v = new AvatarDriver();
  for (let i = 0; i < 20; i++) v.update(i * 16, 1.2, { level: 0.2, notes: [] });
  assert.ok(v.pose.mouth > 0.9);
  const m = new AvatarDriver();
  for (let i = 0; i < 20; i++) m.update(i * 16, 1.2, { level: null, notes: [{ t: 1, d: 1 }] });
  assert.ok(m.pose.mouth > 0.4);
});

test('saved looks are validated', () => {
  assert.ok(isLook(DEFAULT_LOOK));
  assert.ok(!isLook({ ...DEFAULT_LOOK, kind: 'robot' }));
  assert.ok(!isLook({ ...DEFAULT_LOOK, skin: 99 }));
  assert.ok(!isLook(null));
});
