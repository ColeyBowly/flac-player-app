const P: Record<string, string> = {
  play: 'M7 4.5v15l12.5-7.5z', pause: 'M6.5 5h4v14h-4zM13.5 5h4v14h-4z', stop: 'M6 6h12v12H6z', next: 'M5 5v14l9.5-7zM16 5h3v14h-3z', prev: 'M19 5v14l-9.5-7zM5 5h3v14H5z',
  x: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z', min: 'M5 11h14v2H5z', max: 'M5 5h14v14H5zM7 7v10h10V7z', restore: 'M8 4h12v12h-4v4H4V8h4zm2 2v2h6v6h2V6zM6 10v8h8v-8z',
  shrink: 'M3 6h18v12H3zm2 2v8h14v-8zM7 10h6v4H7z', expand: 'M4 4h7v2H7.4l4 4L10 11.4l-4-4V11H4zM20 20h-7v-2h3.6l-4-4 1.4-1.4 4 4V13h2z',
  search: 'M10.5 4a6.5 6.5 0 0 1 5.1 10.5l4.7 4.7-1.4 1.4-4.7-4.7A6.5 6.5 0 1 1 10.5 4zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z',
  shuffle: 'M16 4l5 4-5 4V9h-1.6l-7 8H3v-2h3.5l7-8H16zM3 7h4.4l2 2.3L8.1 11 6.500 9H3zm9.600 7.100 1.900 2.100.7.800H16v-3l5 4-5 4v-3h-1.700l-3-3.300z', repeat: 'M7 6h10V3l5 4-5 4V8H7v4H5V8a2 2 0 0 1 2-2zm10 12H7v3l-5-4 5-4v3h10v-4h2v4a2 2 0 0 1-2 2z',
  vol: 'M4 9h4l5-4.500v15L8 15H4zm11.500-.8a5 5 0 0 1 0 7.600l-1.300-1.500a3 3 0 0 0 0-4.600zm2.600-3a9 9 0 0 1 0 13.600l-1.300-1.500a7 7 0 0 0 0-10.600z', mute: 'M4 9h4l5-4.500v15L8 15H4zm11.200-.2 1.400-1.400 5 5-1.400 1.400zM20.200 7.400l1.400 1.400-5 5-1.400-1.400z',
  fwd: 'M13.500 5 12 6.400 16.600 11H4v2h12.600L12 17.600 13.500 19l7-7z',
  back: 'M10.500 5 12 6.400 7.400 11H20v2H7.400l4.600 4.600L10.500 19l-7-7z', more: 'M5 10h4v4H5zm5.500 0h4v4h-4zM16 10h4v4h-4z', plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
};
export const Icon = ({ n, s = 18 }: { n: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d={P[n]} /></svg>;
