import type { Chart } from './highway';

export interface Loop { start: number; end: number; percent: number }

export function boundaries(c: Chart, duration: number) {
  const bars = c.bars?.length ? c.bars : c.beats.map((_, i) => i).filter(i => (i - c.bar) % 4 === 0);
  const cuts = bars.map(i => c.beats[i]).filter(t => t >= .25 && t <= duration - .25);
  return [0, ...(cuts.length ? cuts : Array.from({ length: Math.max(0, Math.floor((duration - .25) * 4)) }, (_, i) => (i + 1) / 4)), duration];
}

// The engine counts output frames from zero. Put the chart on the same clock
// so calibration and hit windows stay in real milliseconds at every speed.
// Two equal blocks let the player see and hit notes across the seam.
export function practiceChart(c: Chart, level: number, rate: number, loop: Loop) {
  const { start, end, percent } = loop, scale = 100 / percent;
  const period = Math.round((Math.round(end * rate) - Math.round(start * rate)) * scale) / rate;
  const repeats = Math.ceil(6 / period), block = repeats * period;
  const flat = c.levels[level]!, notes: number[] = [], beats: number[] = [], bars: number[] = [], stars: number[] = [];
  const down = new Set(c.bars);
  for (let lap = 0; lap < repeats * 2; lap++) {
    const at = (v: number) => lap * period + (v - start) * scale;
    for (let i = 0; i < flat.length; i += 3) if (flat[i] >= start && flat[i] < end)
      notes.push(at(flat[i]), flat[i + 1], Math.min(flat[i + 2], end - flat[i]) * scale);
    c.beats.forEach((v, i) => {
      if (v < start || v >= end) return;
      if (down.size ? down.has(i) : (i - c.bar) % 4 === 0) bars.push(beats.length);
      beats.push(at(v));
    });
    const power = c.stars ?? [];
    for (let i = 0; i < power.length; i += 2) if (power[i] < end && power[i + 1] > start)
      stars.push(at(Math.max(start, power[i])), at(Math.min(end, power[i + 1])));
  }
  const levels = [...c.levels]; levels[level] = notes;
  return { chart: { ...c, bpm: c.bpm / scale, beats, bars, bar: bars[0] ?? 0, stars, solos: [], levels }, period, block, loop, elapsed: 0 };
}
