// node --test tests/duet.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Duet, VERSION, advance, catalog, cleanCode, clockOffset, decode, displayCode, limiter,
  matches, offset, playable, roomCode, shiftChart, validChart, validCode } from '../ui/src/duet.ts';

const track = { id: 8, title: 'A New Day', artist: 'Light & Shade', dur: 42, path: 'private', album: 'private' };
const another = { ...track, id: 19, title: 'Lighthouse' };
const choice = { part: 'bass', level: 1 };
const chart = {
  bpm: 120, bar: 0, beats: [0, .5, 1, 1.5], bars: [0], stars: [1, 3], solos: [2, 9], made: true,
  levels: [null, Array.from({ length: 20 }, (_, i) => [i + 1, i % 2 ? 33 : 8, .2]).flat(), null, null]
};
function outline(seed = 3) {
  return Array.from({ length: 1200 }, () => 35 + ((seed = seed * 16807 % 2147483647) % 25));
}
const shifted = (x, n) => [...Array(n).fill(0), ...x.map(v => v - 4)].slice(0, x.length);
const wire = m => decode(JSON.stringify(m));

test('room codes round-trip as spoken groups, with no ambiguous digits or letters', () => {
  for (let i = 0; i < 64; i++) {
    const code = roomCode();
    assert.match(code, /^[234679ACDEFHJKMNPQRTUVWXY]{15}$/);
    assert.equal(cleanCode(displayCode(code).toLowerCase()), code);
    assert.ok(validCode(code));
  }
  assert.ok(!validCode('short') && !validCode('0'.repeat(15)));
});

test('song matches tolerate remasters and duration boundaries, catalog tokens change per room', async () => {
  const guest = { title: 'A NÉW DAY (2014 Remastered)', artist: 'Light and Shade', dur: 43.99 };
  assert.ok(matches(track, guest));
  assert.ok(!matches(track, { ...guest, dur: 44.01 }));
  assert.ok(!matches(track, { ...guest, artist: 'Someone else' }));
  assert.ok(!playable({ ...track, title: 'file:///private' }));
  const { tokens } = await catalog([guest], 'one');
  assert.equal(tokens[0].length, 16);
  assert.notDeepEqual(tokens, (await catalog([guest], 'two')).tokens);
  assert.deepEqual((await catalog([track, another], 'one', new Set(tokens))).common, [track]);
});

test('find a quieter late or early intro and reject silence, unrelated or ambiguous rhythms', () => {
  const a = outline(), b = shifted(a, 37);
  assert.equal(offset(a, b), .74);
  assert.equal(offset(b, a), -.74);
  assert.equal(offset(a, a), 0);
  assert.equal(offset(a, outline(11)), null);
  const silence = Array(3000).fill(0);
  assert.equal(offset(silence, silence), null);
  const pulse = silence.map((_, i) => i % 12 ? 40 : 60);
  assert.equal(offset(pulse, pulse), null);
  const c = shiftChart(chart, 1, .74, 42);
  assert.equal(c.levels[1][0], 1.74);
  assert.equal(c.levels[1][4], 33);
  assert.equal(c.stars[0], 1.74);
  assert.equal(c.beats[0], .74);
  assert.equal(chart.levels[1][0], 1);
});

test('use the fastest round trip even with very different page clock origins', () => {
  assert.equal(clockOffset([{ sent: 20, at: 5, received: 100 }, { sent: 105, at: 10, received: 107 }]), -96);
});

test('reject malformed data, hidden fields, excessive rates, oversized lists and invalid score values', () => {
  for (const raw of ['{', 'null', '[]', 3, {}, new Uint8Array(3), ' '.repeat(524288) + '{}', '{"__proto__":{},"k":"alive"}'])
    assert.equal(decode(raw), null);
  for (const m of [
    { k: 'hello', version: 1, host: true, name: 'x'.repeat(25) },
    { k: 'hello', version: 1, host: true, name: 'a\u202eb' },
    { k: 'song', round: 1, song: track },
    { k: 'outline', round: 1, data: Array(3001).fill(3) },
    { k: 'library', hashes: ['not a hash'] }, { k: 'library', hashes: Array(16001).fill('a'.repeat(16)) },
    { k: 'pick', round: -1, choice }, { k: 'pick', round: 1, choice: { ...choice, part: 'other' } },
    { k: 'start', round: 1, at: '3', from: 0, battle: false }, { k: 'ping', sent: -1 },
    { k: 'score', round: 1, value: { score: 1, streak: 0, times: 9, health: 5 } },
    { k: 'score', round: 1, value: { score: 1.1, streak: 0, times: 1, health: 5 } },
    { k: 'score', round: 1, value: { score: 1, streak: 0, times: 1, health: 1001 } }, { k: 'score', round: 1, value: { score: 1, streak: 0, times: 1 } },
    { k: 'attack', round: 1, kind: 6 }, { k: 'attack', round: 1, kind: -1 }, { k: 'mode', round: 1, battle: 1 }, { k: 'start', round: 1, at: 3, from: 0 },
    { k: 'ready', round: 1, extra: true }
  ]) assert.equal(wire(m), null);
  const rate = limiter();
  for (let i = 0; i < 48; i++) assert.ok(rate(12, 'msg', false));
  assert.ok(!rate(500, 'msg', false));
  for (let i = 0; i < 6; i++) assert.ok(rate(1013, 'msg', true));
  assert.ok(!rate(1100, 'msg', true));
  assert.ok(!rate(2200, 'x'.repeat(1048577), false));
});

test('charts are restricted to one level, legal masks, ordered notes, finite timing and bounded arrays', () => {
  assert.ok(validChart(chart, 1, track.dur));
  assert.ok(wire({ k: 'notes', round: 1, choice, chart }));
  for (const v of [{ bpm: Infinity }, { bpm: 0 }, { beats: [3, 1] }, { bars: [4] }, { stars: [2] }, { solos: [2] }, { solos: [3, 1] },
    { beats: Array(7501).fill(0) }, { levels: [] }, { private: 1 }, { made: 'yes' }])
    assert.ok(!validChart({ ...chart, ...v }, 1, 42));
  for (const [i, v] of [[0, -1], [1, 0], [1, 32], [1, 16], [1, 65], [1, 2.5], [2, 800], [3, 1], [5, NaN]]) {
    const c = structuredClone(chart); c.levels[1][i] = v;
    assert.ok(!validChart(c, 1, 42));
  }
});

function pair({ library = [track, another], sound = shifted(outline(), 7), fallback = false } = {}) {
  const queue = [], calls = [], starts = [], sent = [], pauses = [], peers = [], hits = [];
  for (const host of [true, false]) {
    const d = new Duet(host, 'secret', host ? 'Player 1' : 'Player 2', choice, track, host ? [track, another] : library, {
      refresh() {}, lobby() {}, position: () => host ? 5 : 5.14,
      score: () => ({ score: host ? 100 : 500, times: 1, streak: 1, health: 600 }), attack: kind => hits.push({ host, kind }),
      outline: async () => host ? outline() : sound,
      notes: async () => { calls.push(host); return fallback && host && calls.length === 2 ? null : chart; },
      pause: () => pauses.push(host), start: (at, from, resume) => starts.push({ host, at, from, resume })
    });
    peers.push(d);
    d.attach({ send: raw => { sent.push(raw); queue.push(() => peers[host ? 1 : 0].receive(raw)); }, close() {} });
  }
  const drain = async () => {
    for (let i = 0; i < 12; i++) {
      while (queue.length) queue.shift()();
      await new Promise(r => setImmediate(r));
    }
  };
  return { peers, calls, starts, sent, pauses, drain, hits };
}

test('both players ready and pause together, resume once, compare, rematch and pick the next song', async () => {
  const { peers, starts, calls, pauses, drain, sent } = pair();
  const [a, b] = peers;
  await drain();
  assert.ok(a.chart && b.chart);
  assert.deepEqual(calls, [true, true]);
  assert.ok(sent.every(raw => !raw.includes('private') && !raw.includes('secret')));
  assert.ok(Math.abs(b.chart.levels[1][0] - 1.14) < 1e-9);
  for (const d of peers) { d.markReady(); d.markReady(); }
  await drain();
  assert.equal(starts.length, 2);
  assert.ok(Math.abs(starts[0].at - starts[1].at - 140) < 10);
  for (const d of peers) { d.heard(); d.pause(); }
  await drain();
  assert.deepEqual(pauses, [true, false]);
  for (const d of peers) d.resume();
  await drain();
  assert.deepEqual(starts.slice(2).map(s => s.from), [5, 5.14]);
  for (const d of peers) { d.heard(); d.finish(); }
  await drain();
  assert.equal(a.other.score, 500); assert.equal(b.other.score, 100);
  // Start another rate window. A real song lasts much longer than the test clock.
  await new Promise(resolve => setTimeout(resolve, 1010));
  b.again(false); await drain();
  assert.ok(peers.every(d => d.phase === 'setup' && d.chart && !d.ready && !d.otherReady));
  for (const d of peers) d.markReady();
  await drain();
  for (const d of peers) { d.heard(); d.finish(); }
  await drain();
  await new Promise(resolve => setTimeout(resolve, 1010));
  a.again(true); await drain();
  assert.ok(peers.every(d => d.track.id === another.id && !d.ready));
});

test('a longer recording can pause and resume while the friend is already on results', async () => {
  const { peers, starts, drain } = pair();
  const [a, b] = peers;
  await drain();
  peers.forEach(d => d.markReady()); await drain();
  peers.forEach(d => d.heard());
  a.finish(); await drain();
  b.pause(); b.resume(); await drain();
  assert.equal(a.phase, 'done');
  assert.equal(b.phase, 'countdown');
  assert.equal(starts.at(-1).from, 5.14);
  b.heard(); b.finish(); await drain();
  assert.ok(peers.every(d => d.phase === 'done' && d.ended));
});

test('missing file, different recording, guest fallback and stale notes', async () => {
  const missing = pair({ library: [another] });
  await missing.drain();
  assert.ok(missing.peers.every(d => d.problem.includes('local copy') && !d.chart));
  missing.peers[0].select(another); await missing.drain();
  assert.ok(missing.peers.every(d => d.chart && !d.problem));
  const different = pair({ sound: outline(77) });
  await different.drain();
  assert.ok(different.peers.every(d => d.problem.includes('differ') && !d.chart));
  const fallback = pair({ fallback: true }); await fallback.drain();
  assert.deepEqual(fallback.calls, [true, true, false]);
  assert.equal(fallback.peers[1].chart.levels[1][0], 1);
  fallback.peers[1].receive(JSON.stringify({ k: 'notes', round: 2, chart: null, choice }));
  assert.equal(fallback.calls.length, 3);
});

test('version refusal, wrong-role starts, invalid data and drops in every phase stay closed', async () => {
  const { peers } = pair();
  peers[0].receive(JSON.stringify({ k: 'hello', version: VERSION + 1, host: false, name: 'Player' }));
  assert.match(peers[0].message, /versions/);
  peers[1].receive('broken');
  assert.ok(peers.every(d => d.closed));
  const session = pair(); await session.drain();
  for (const d of session.peers) d.receive(JSON.stringify({ k: 'start', at: performance.now() + 500, from: 0, round: 1, battle: false }));
  assert.equal(session.starts.length, 0);
  for (const p of ['waiting', 'setup', 'sync', 'countdown', 'playing', 'paused', 'done']) {
    assert.equal(advance(p, 'disconnect'), 'closed');
    const [d] = pair().peers; d.phase = p; d.receive(JSON.stringify({ k: 'bye' }));
    d.receive(JSON.stringify({ k: 'ready', round: 1 })); d.resume(); d.heard(); d.markReady(); d.finish();
    assert.ok(d.closed);
  }
});

test('a battle is agreed on by the host, and attacks reach only the other player', async () => {
  const { peers, drain, hits, sent } = pair(), [a, b] = peers; await drain();
  b.fight(true); await drain(); assert.ok(!a.battle && !b.battle);
  a.fight(true); await drain(); assert.ok(a.battle && b.battle);
  b.attack(2); await drain(); assert.equal(hits.length, 0);
  peers.forEach(d => d.markReady()); await drain(); assert.ok(sent.some(raw => /"k":"start".*"battle":true/.test(raw)));
  peers.forEach(d => d.heard()); a.attack(3); b.attack(0); await drain(); assert.deepEqual(hits, [{ host: false, kind: 3 }, { host: true, kind: 0 }]);
  a.finish(); await drain(); b.attack(1); await drain(); assert.equal(hits.length, 2);
});
test('nobody can attack in a duet', async () => {
  const { peers, drain, hits } = pair(), [a, b] = peers; await drain(); peers.forEach(d => d.markReady()); await drain(); peers.forEach(d => d.heard());
  a.attack(3); await drain(); assert.equal(hits.length, 0); assert.ok(!b.battle);
});
