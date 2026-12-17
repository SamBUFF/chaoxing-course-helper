import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSlowPlayback, pickNextPlayline } from '../scripts/lib-cdn.mjs';

const lines = [
  { label: '公网1', prefix: 's2', ispublic: true, net: 'p1', indexorder: 0 },
  { label: '公网2', prefix: 's1', ispublic: true, net: 'p2', indexorder: 1 },
  { label: '本校', prefix: 's0', ispublic: false, net: 's0', indexorder: 1 },
];

test('优先切到下一条公开线路，并返回数组下标而不是重复的 indexorder', () => {
  assert.deepEqual(pickNextPlayline(lines, 's2', []), {
    index: 1, label: '公网2', prefix: 's1', net: 'p2',
  });
});

test('当前线路已被试过时不回头，也不会选非公开的本校线路', () => {
  assert.equal(pickNextPlayline(lines, 's1', ['s2', 's1']), null);
  assert.equal(pickNextPlayline([lines[2]], '', []), null);
  assert.equal(pickNextPlayline([], 's2', []), null);
});

test('isSlowPlayback 把明显低于期望倍速的进展与播放中零进展判为偏慢', () => {
  assert.equal(isSlowPlayback({ advancedSeconds: 12, elapsedSeconds: 6, playbackRate: 2 }), false);
  assert.equal(isSlowPlayback({ advancedSeconds: 4, elapsedSeconds: 6, playbackRate: 2 }), true);
  assert.equal(isSlowPlayback({ advancedSeconds: 0, elapsedSeconds: 6, playbackRate: 2 }), true);
  assert.equal(isSlowPlayback({ advancedSeconds: 4, elapsedSeconds: 6, playbackRate: 1 }), false);
});
