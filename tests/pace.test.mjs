// node --test tests/pace.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace, clean } from './rules.mjs';
test.after(clean);
const run = (p, gap, ms) => { for (let t = 0; t < ms; t += gap) p.see(gap, true); return p.fine; };

test('coming back from being minimized never makes the picture coarser', () => {
  const p = new Pace(); run(p, 8, 5000);
  for (let i = 0; i < 5; i++) { assert.equal(p.see(90000, true), false); run(p, 8, 3000); }
  assert.equal(p.fine, 1);
});
test('a slow PC gets a coarser picture, and a finer one again once it keeps up', () => {
  const p = new Pace(); assert.ok(run(p, 40, 1000) < 1); assert.ok(run(p, 40, 9000) >= .3); const low = p.fine; assert.ok(run(p, 8, 700000) > low);
});
test('it does not go back and forth when full size is too much', () => {
  const p = new Pace(); let turns = 0; for (let t = 0; t < 600000;) { const gap = p.fine > .8 ? 40 : 8; if (p.see(gap, true)) turns++; t += gap; }
  assert.ok(turns <= 12, `${turns} changes in ten minutes`); assert.ok(p.fine < 1);
});
test('coming back gives a picture that had been made coarser a fresh start', () => {
  const p = new Pace(); run(p, 40, 2000); assert.ok(p.fine < 1); assert.equal(p.see(5000, true), true); assert.equal(p.fine, 1);
});
