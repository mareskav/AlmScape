import assert from 'node:assert/strict';
import { test } from 'node:test';
import { due } from '../src/AlmScape/web/pace.js';

// Frames drawn in a second on a display that refreshes `hz` times.
function drawn(hz, fps, seconds = 10) {
  let last = 0;
  let frames = 0;
  for (let tick = 1; tick <= hz * seconds; tick++) {
    const next = due(tick * 1000 / hz, last, 1000 / fps);
    if (next === null) continue;
    last = next;
    frames++;
  }
  return frames / seconds;
}

test('the asked rate is drawn, whether or not it divides the display rate', () => {
  for (const hz of [59.94, 60, 120, 144, 165]) {
    for (const fps of [15, 24, 30, 50]) {
      assert.ok(Math.abs(drawn(hz, fps) - fps) < 0.5, `${fps} fps on ${hz} Hz: ${drawn(hz, fps)}`);
    }
  }
});

test('a display slower than the asked rate is followed', () => {
  assert.equal(drawn(30, 60), 30);
});

test('after a pause there is no burst of frames to catch up', () => {
  const interval = 1000 / 30;
  const last = due(60_000, 0, interval);
  assert.notEqual(due(60_001, last, interval), null);
  assert.equal(due(60_002, due(60_001, last, interval), interval), null);
});
