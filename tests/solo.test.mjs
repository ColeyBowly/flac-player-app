// node --test tests/solo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The rules live beside the drawing code, so only the rules are loaded here.
const source = readFileSync(new URL('../ui/src/highway.ts', import.meta.url), 'utf8').split(/\r?\nconst LINE = /)[0].replace(/^import .*$/gm, '').replaceAll(/: RGB\[\]/g, '');
const folder = mkdtempSync(join(tmpdir(), 'faceplate-')), file = join(folder, 'rules.mts'); writeFileSync(file, source.replace('constructor(flat: number[], readonly lanes: number, readonly strum: boolean, chart: Chart, open = strum) {', 'lanes: number; strum: boolean;\n  constructor(flat: number[], lanes: number, strum: boolean, chart: Chart, open = strum) { this.lanes = lanes; this.strum = strum;'));
const { Round } = await import(pathToFileURL(file)); test.after(() => rmSync(folder, { recursive: true }));

const flat = Array.from({ length: 40 }, (_, i) => [1 + i * .25, 1 << i % 5, 0]).flat();
const chart = { bpm: 120, bar: 0, beats: Array.from({ length: 30 }, (_, i) => i * .5), levels: [], stars: [1, 2], solos: [3, 7] };
const play = (r, skip = () => false) => { for (let t = 0; t < 13; t += .01) { for (const n of r.notes) if (!n.got && !n.gone && t >= n.at && !skip(n)) { const l = Math.log2(n.lanes); r.press(l, t); r.release(l, t); } r.update(t, false); } };

test('a solo counts its own notes, pays once and leaves the stars alone', () => {
  const r = new Round(flat, 5, false, chart), plain = new Round(flat, 5, false, { ...chart, solos: undefined }); assert.equal(r.solos.length, 1); assert.equal(r.solos[0].total, 16); assert.equal(r.solo(1), null); assert.ok(r.solo(2.5));
  play(r); play(plain); assert.equal(r.solos[0].got, 16); assert.equal(r.solos[0].bonus, 1600); assert.ok(Math.abs(r.score - plain.score - 1600) < 1e-6); assert.equal(r.stars, plain.stars); assert.equal(r.soloed, 1); assert.equal(plain.soloed, null); assert.equal(r.solo(12), null);
});
test('missed notes bring the solo down', () => { const r = new Round(flat, 5, false, chart); play(r, n => n.at >= 3 && n.at < 5); assert.equal(r.solos[0].lost, 8); assert.equal(r.soloed, .5); assert.equal(r.solos[0].bonus, 800); });
