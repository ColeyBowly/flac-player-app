// node --test tests/battle.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Round, battle, crowd, clean } from './rules.mjs';
test.after(clean);
const { Fighter, Boss, ATTACKS, BOSSES, STRING, HELD } = battle, { Crowd, Part, choruses } = crowd;
const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const chart = { bpm: 120, bar: 0, beats: Array.from({ length: 500 }, (_, i) => i * .5), levels: [], stars: Array.from({ length: 12 }, (_, i) => [10 + i * 18, 13 + i * 18]).flat() };
const flat = (n = 1000, every = .22) => Array.from({ length: n }, (_, i) => [2 + i * every, 1 << i % 5, 0]).flat();

test('a snapped string plays nothing until it is tapped back', () => {
  const r = new Round(flat(), 5, false, chart); let mended = -1; r.onMend = l => { mended = l; }; r.snap(1.3); const lane = r.broken.findIndex(n => n > 0); assert.equal(lane, 0);
  r.press(0, 2); assert.equal(r.hit, 0); for (let i = 0; i < 5; i++) r.press(0, 2.01); assert.equal(mended, 0); assert.equal(r.broken[0], 0); r.press(0, 2.02); assert.equal(r.hit, 1);
});
test('double notes need two keys and only last a while', () => {
  const r = new Round(flat(), 5, false, chart); r.double(5, 13); const bits = n => n.toString(2).replaceAll('0', '').length;
  for (const n of r.notes) assert.equal(bits(n.lanes), n.at >= 5 && n.at < 13 ? 2 : 1); assert.ok(r.notes.every(n => n.lanes < 32));
});
test('finished glowing notes earn attacks instead of power', () => {
  const r = new Round(flat(), 5, false, chart), me = new Fighter(4.5, random(3)); r.onEarn = () => me.earn();
  for (let t = 0; t < 70; t += .02) r.update(t, true); assert.equal(r.power, 0); assert.equal(me.held.length, HELD); const first = me.held[0]; assert.equal(me.fire(), first); assert.equal(me.held.length, HELD - 1);
});
test('attacks wear off, and the same one starts over rather than piling up', () => {
  const f = new Fighter(5); f.suffer(STRING, 10); f.suffer(STRING, 14); assert.equal(f.hurt.length, 1); assert.ok(f.has(STRING, 14 + ATTACKS[STRING].secs - .1)); assert.ok(!f.under(14 + ATTACKS[STRING].secs)); f.suffer(2, 30); assert.equal(f.hurt.length, 1);
});
test('left alone every boss survives the song, and the better ones do better', () => {
  const ends = BOSSES.map((_, level) => { let sum = 0; for (let s = 1; s <= 20; s++) { const b = new Boss(level, new Round(flat(), 5, false, chart), 4.5, random(s * 991)); for (let t = 0; t < 225; t += .1) b.update(t); assert.ok(b.me.health > 0); sum += b.me.health; } return sum / 20; });
  assert.ok(ends[0] < ends[2], ends.join());
});
test('a steady stream of attacks beats the rookie, and takes far more against the legend', () => {
  const wins = level => { let won = 0; for (let s = 1; s <= 30; s++) { const b = new Boss(level, new Round(flat(), 5, false, chart), 4.5, random(s * 77)); for (let t = 0, next = 14; t < 225; t += .1) { b.update(t); if (t >= next) { b.me.suffer(Math.floor(t) % 6, t); next += 18; } } if (b.me.down) won++; } return won; };
  const rookie = wins(0), legend = wins(2); assert.ok(rookie >= 24, 'rookie ' + rookie); assert.ok(legend < rookie, 'legend ' + legend);
});
test('a boss fires back, but only what it has earned', () => { const b = new Boss(2, new Round(flat(), 5, false, chart), 4.5, random(5)); let shots = 0; for (let t = 0; t < 225; t += .1) if (b.update(t) !== null) shots++; assert.ok(shots >= 6 && shots <= 12, String(shots)); });

const lyrics = [[10, 'Walking down the empty street'], [14, 'Nobody knows my name'], [18, 'We are the light tonight'], [22, 'Burning up the open sky'], [26, ''], [40, 'Another verse that is new'], [44, 'With different words again'], [48, 'We are the light tonight'], [52, 'Burning up the open sky'], [60, '']].map(([t, text]) => ({ t, text }));
test('choruses are the lines that come back', () => { assert.deepEqual(choruses(lyrics, 200).map(c => c.map(Math.round)), [[18, 26], [48, 59]]); assert.deepEqual(choruses(lyrics.slice(0, 5), 200), []); });
test('the part is cut on a miss and comes back with the next note', () => {
  const sent = [], c = new Crowd((w, a) => sent.push([w, a]), true, true), r = new Round(flat(60), 5, false, chart); r.onQuiet = w => c.quiet(w, now); let now = 0;
  const cuts = () => sent.filter(s => s[0] === 'gameCut').map(s => s[1].on); for (; now < 3.2; now += .02) { r.update(now, false); c.update(now, .02, r, [], true); } assert.deepEqual(cuts(), [true]);
  const n = r.notes.find(n => n.at > now && !n.got); r.press(Math.log2(n.lanes), n.at); c.update(n.at, .02, r, [], true); assert.deepEqual(cuts(), [true, false]);
});
test('a crowd sulks at misses, comes round, and cheers a streak', () => {
  const sent = [], c = new Crowd((w, a) => sent.push([w, a]), true, true), r = new Round(flat(400, .2), 5, false, chart); let t = 0; for (; t < 14; t += .02) { r.update(t, false); c.update(t, .02, r, [[0, 100]], true); } assert.ok(c.mood < -.6); assert.ok(!c.sings(5, [[0, 100]])); assert.ok(sent.some(s => s[1].name === 'boo'));
  for (; t < 40; t += .02) { r.update(t, true); c.update(t, .02, r, [[0, 100]], true); } assert.ok(c.mood > .6); assert.ok(c.sings(39, [[0, 100]])); assert.ok(sent.some(s => /cheer/.test(s[1].name)));
});
test('the band knows what was played last and what comes next', () => {
  const p = new Part([1, 4, 0, 2, 1, 1.5, 5, 16, 0], chart, 'guitar'); let h = p.at(.5, true); assert.equal(h.ago, Infinity); assert.equal(h.next, .5); h = p.at(2.5, true); assert.equal(h.lanes, 1); assert.ok(h.held); assert.equal(h.next, 2.5); h = p.at(4, true); assert.ok(!h.held); h = p.at(1.25, true); assert.equal(h.lanes, 4); h = p.at(9, true); assert.equal(h.next, Infinity);
  assert.equal(p.at(1.2, true).then, 1, 'the hand knows which note is next'); assert.equal(p.at(2.5, true).then, 16); assert.equal(p.at(6, true).then, 0);
  const drums = new Part(null, chart, 'drums'); assert.equal(drums.at(4.01, true).lanes & 3, 1); assert.equal(drums.at(4.51, true).lanes & 3, 2); assert.equal(drums.at(4, false).ago, Infinity);
});
