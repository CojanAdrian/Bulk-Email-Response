// The 3D map's colours for each theme, as "r,g,b" strings. Few on purpose:
// land and lanes are one neutral tint, the open lane is the theme's accent,
// and gold keeps its one meaning (a proven lane / starred carrier).
export const PALETTES = {
  nightline: { dot: '205,205,200', line: '235,235,230', lane: '235,235,230', a: '255,255,255', b: '200,210,255', gold: '240,196,98', label: '245,245,242', glow: '255,255,255' },
  midnight: { dot: '150,172,214', line: '170,190,230', lane: '190,208,245', a: '79,140,255', b: '94,231,255', gold: '240,196,98', label: '232,238,255', glow: '90,140,255' },
  aurora: { dot: '130,200,186', line: '150,220,204', lane: '185,240,226', a: '45,212,191', b: '170,255,225', gold: '240,196,98', label: '226,255,247', glow: '60,220,190' },
  rose: { dot: '214,160,180', line: '230,180,198', lane: '245,205,220', a: '255,110,160', b: '255,190,150', gold: '240,196,98', label: '255,236,243', glow: '255,120,170' },
};

export const THEMES = [
  { value: 'nightline', label: 'Nightline', swatch: ['#000000', '#f5f5f2'] },
  { value: 'midnight', label: 'Midnight', swatch: ['#040710', '#84b0ff'] },
  { value: 'aurora', label: 'Aurora', swatch: ['#020a0a', '#68e8cd'] },
  { value: 'rose', label: 'Rose', swatch: ['#0c0509', '#ff96b6'] },
];

export function paletteFor(theme) {
  return PALETTES[theme] || PALETTES.nightline;
}
