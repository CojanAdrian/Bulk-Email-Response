// The 3D map's colours for each theme, as "r,g,b" strings. The land is a
// field of dots washed from one tint (dot, west) into another (dot2, east);
// the open lane runs from the theme's first accent (a) into its second (b);
// gold keeps its one meaning (a proven lane / starred carrier).
export const PALETTES = {
  nightline: { dot: '205,205,200', dot2: '205,205,200', line: '235,235,230', lane: '235,235,230', a: '255,255,255', b: '200,210,255', gold: '240,196,98', label: '245,245,242', glow: '255,255,255' },
  midnight: { dot: '120,150,255', dot2: '90,220,255', line: '150,180,240', lane: '190,210,250', a: '122,162,255', b: '86,226,255', gold: '240,196,98', label: '232,238,255', glow: '80,130,255' },
  aurora: { dot: '90,230,190', dot2: '170,140,255', line: '140,220,200', lane: '190,240,226', a: '94,234,196', b: '176,140,255', gold: '240,196,98', label: '226,255,247', glow: '60,220,190' },
  rose: { dot: '255,130,175', dot2: '190,150,255', line: '230,180,205', lane: '250,210,225', a: '255,140,182', b: '196,154,255', gold: '240,196,98', label: '255,236,243', glow: '255,110,170' },
  volt: { dot: '200,240,80', dot2: '220,220,205', line: '210,215,190', lane: '235,240,215', a: '212,255,64', b: '250,255,210', gold: '240,196,98', label: '244,244,234', glow: '200,255,60' },
  arctic: { dot: '190,215,255', dot2: '190,170,255', line: '200,215,240', lane: '225,235,255', a: '214,230,255', b: '196,176,255', gold: '240,196,98', label: '238,244,252', glow: '160,200,255' },
};

// swatch: page colour, first accent, second accent.
export const THEMES = [
  { value: 'nightline', label: 'Nightline', swatch: ['#000000', '#f5f5f2', '#cdd4eb'] },
  { value: 'midnight', label: 'Midnight', swatch: ['#030612', '#7aa2ff', '#56e2ff'] },
  { value: 'aurora', label: 'Aurora', swatch: ['#02090a', '#5eeac4', '#b08cff'] },
  { value: 'rose', label: 'Rose', swatch: ['#0d050b', '#ff8cb6', '#c49aff'] },
  { value: 'volt', label: 'Volt', swatch: ['#0a0a09', '#d4ff40', '#faffd2'] },
  { value: 'arctic', label: 'Arctic', swatch: ['#0a0e14', '#d6e6ff', '#c4b0ff'] },
];

export function paletteFor(theme) {
  return PALETTES[theme] || PALETTES.nightline;
}
