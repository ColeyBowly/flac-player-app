import { cover, day, duration, months, type Ranked, type Review } from './history';

// Draw from the same summary as the page. Only music metadata goes on the card.
export async function poster(r: Review, period: string) {
  const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1920;
  const g = canvas.getContext('2d')!, css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue('--' + name).trim();
  const glass = color('glass'), glow = color('glow'), hot = color('hot'), ink = color('ink'), well = color('well');
  function text(value: string | number, x: number, y: number, size: number, fill: string, width = 940, weight = 680) {
    let s = String(value).replace(/(?:[a-z]:[\\/]|\\\\|file:|https?:\/\/|^\/).*/i, '…');
    g.fillStyle = fill; g.font = weight + ' ' + size + 'px "Archivo Variable", "Segoe UI"';
    if (g.measureText(s).width > width) {
      let end = Math.min(140, s.length);
      while (end && g.measureText(s.slice(0, end) + '…').width > width) end--;
      s = s.slice(0, end) + '…';
    }
    g.fillText(s, x, y);
  }
  function disc(x: number, y: number, radius: number) {
    g.save(); g.translate(x, y);
    for (let i = 0; i < 26; i++) {
      g.beginPath(); g.arc(0, 0, radius * (1 - i * .028), 0, 2 * Math.PI);
      g.lineWidth = radius / 85; g.strokeStyle = i % 5 ? glow : hot; g.globalAlpha = i % 5 ? .28 : .8; g.stroke();
    }
    g.globalAlpha = 1; g.fillStyle = hot; g.beginPath(); g.arc(0, 0, radius * .25, 0, 2 * Math.PI); g.fill();
    g.fillStyle = glass; g.beginPath(); g.arc(0, 0, radius * .055, 0, 2 * Math.PI); g.fill(); g.restore();
  }
  async function tile(item: Ranked, x: number, y: number, size: number) {
    const img = new Image(), url = cover(item);
    if (url) {
      img.crossOrigin = 'anonymous'; img.src = url;
      try { await img.decode(); g.drawImage(img, x, y, size, size); return; } catch { }
    }
    g.fillStyle = glass; g.fillRect(x, y, size, size); disc(x + size / 2, y + size / 2, size * .45);
  }
  await document.fonts.ready;
  g.fillStyle = well; g.fillRect(0, 0, 1080, 1920);
  g.fillStyle = glass; g.fillRect(0, 0, 1080, 733);
  disc(970, 106, 288);
  text('Faceplate', 68, 100, 54, glow); text('LISTENING REPORT', 72, 163, 28, hot);
  text(period, 59, 362, period.length > 4 ? 158 : 196, glow, 605, 790);
  const [value, unit] = duration(r.seconds);
  [[value, unit], [r.songs.toLocaleString(), r.songs === 1 ? 'song' : 'songs'], [r.plays.toLocaleString(), r.plays === 1 ? 'play' : 'plays']].forEach(([v, label], i) => {
    text(v, 68 + i * 325, 488, String(v).length > 5 ? 61 : 82, glow, 288); text(label, 72 + i * 325, 535, 34, glow);
  });
  const max = Math.max(...r.months);
  r.months.forEach((m, i) => {
    const height = m ? Math.max(7, 94 * m / max) : 2;
    g.fillStyle = m === max ? hot : glow; g.fillRect(72 + i * 79, 650 - height, 62, height);
    text(months[i], 77 + i * 79, 694, 25, glow);
  });
  const rows = [['Top song', r.tracks[0]], ['Top artist', r.artists[0]], ['Top album', r.albums[0]]] as const;
  const visible = rows.filter(([, item]) => item);
  if (r.songs === 1 && r.tracks.length) {
    const song = r.tracks[0];
    g.fillStyle = glass; g.fillRect(72, 796, 936, 444); disc(673, 1018, 203);
    await tile(song, 201, 818, 400);
    text('ON THE TURNTABLE', 72, 1322, 31, color('ink2'));
    text(song.name, 68, 1424, 78, ink);
    text([song.by, r.albums[0]?.name].filter(Boolean).join('  /  '), 72, 1505, 42, color('ink2'), 936, 500);
  } else if (visible.length) {
    const step = 802 / visible.length;
    await Promise.all(visible.map(async ([label, item], i) => {
      const y = 785 + i * step, size = Math.min(300, step - 40);
      await tile(item, 72, y, size);
      text(label.toUpperCase(), 110 + size, y + 49, 31, color('ink2'));
      text(item.name, 108 + size, y + 126, 59, ink, 900 - size);
      text(item.by || item.plays.toLocaleString() + (item.plays === 1 ? ' play' : ' plays'), 110 + size, y + 183, 36, color('ink2'), 890 - size, 500);
    }));
  } else {
    g.fillStyle = glass; g.fillRect(72, 800, 936, 700); disc(540, 1150, 306);
  }
  g.fillStyle = color('sel'); g.fillRect(70, 1600, 940, 3);
  text('BUSIEST DAY', 70, 1695, 31, color('ink2')); text('LONGEST RUN', 650, 1695, 31, color('ink2'));
  text(day(r.busiest), 68, 1773, 54, ink, 550); text(r.run + (r.run === 1 ? ' day' : ' days'), 648, 1773, 54, ink, 360);
  g.fillStyle = color('hotbody'); g.fillRect(70, 1840, 940, 12);
  return canvas.toDataURL('image/png').split(',')[1];
}
