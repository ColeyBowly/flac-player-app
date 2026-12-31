// node --test tests/practice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { boundaries, practiceChart } from '../ui/src/practice.ts';

const chart = {
  bpm: 120, bar: 1, beats: [0, .5, 1, 1.5, 2, 2.5, 3, 3.5, 4], bars: [1, 4, 7],
  levels: [[.4, 1, .2, .5, 4, 0, 1.2, 34, 1, 2, 8, .1]], stars: [.4, 1.6]
};

test('snap to explicit irregular bars, inferred bars, or quarter seconds', () => {
  assert.deepEqual(boundaries(chart, 4), [0, .5, 2, 3.5, 4]);
  assert.deepEqual(boundaries({ ...chart, bars: null }, 4), [0, .5, 2.5, 4]);
  assert.deepEqual(boundaries({ ...chart, bars: null, beats: [] }, 1), [0, .25, .5, .75, 1]);
});

test('retain hammer-on flags, trim holds and preview the next bar on the audible clock', () => {
  const p = practiceChart(chart, 0, 44100, { start: .5, end: 2, percent: 70 });
  const notes = p.chart.levels[0];
  assert.deepEqual(notes.slice(0, 5), [0, 4, 0, 1, 34]);
  assert.equal(notes[5], .8 * (100 / 70));
  assert.equal(notes[6], p.period);
  assert.equal(notes[notes.length / 2], p.block);
  assert.deepEqual(p.chart.bars.slice(0, 2), [0, 3]);
  assert.equal(p.chart.stars[0], 0);
  assert.equal(p.chart.bpm, 84);
});

test('frame rounding stays aligned for a long practice session', () => {
  for (let percent = 50; percent <= 100; percent += 5) {
    const rate = 48000, start = .412345, end = 2.78643;
    const p = practiceChart(chart, 0, rate, { start, end, percent });
    const frames = Math.round(end * rate) - Math.round(start * rate);
    assert.equal(Math.round(1000 * p.period * rate), 1000 * Math.floor((frames * 100 + Math.floor(percent / 2)) / percent));
  }
});
