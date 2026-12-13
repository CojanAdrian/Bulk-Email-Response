/** @type {import('tailwindcss').Config} */

// Every colour token is stored as RGB channels in src/styles/tokens.css, so
// opacity modifiers (bg-accent/20) work on them.
const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

const TOKEN_NAMES = [
  'shell-bg', 'shell-surface', 'shell-text', 'shell-text-muted', 'shell-border',
  'surface', 'surface-alt', 'text', 'text-muted', 'border',
  'field', 'field-border', 'control', 'control-border', 'control-hover',
  'accent', 'accent-strong', 'accent-2', 'accent-ink', 'focus', 'hot',
  'success', 'success-bg', 'error', 'error-bg', 'warning', 'warning-bg',
  'tag', 'tag-bg', 'info', 'info-bg',
  'gold', 'gold-soft', 'gold-ink', 'gold-surface', 'gold-text',
];

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: Object.fromEntries(TOKEN_NAMES.map((name) => [name, token(name)])),
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
      },
      // One type scale for the whole app. Sizes only: line height stays the
      // page's 1.5 unless a leading-* class says otherwise.
      fontSize: {
        '2xs': '11px',
        xs: '12px',
        sm: '13px',
        base: '15px',
        lg: '17px',
        xl: '20px',
        '2xl': '24px',
        '3xl': '28px',
        '4xl': '34px',
      },
      // Five corner sizes: chip, card, panel, sheet, modal.
      borderRadius: {
        chip: '6px',
        card: '14px',
        panel: '18px',
        sheet: '28px',
        modal: '34px',
        '4xl': '2rem',
      },
      transitionTimingFunction: {
        smooth: 'var(--soft)',
        soft: 'var(--soft)',
        spring: 'var(--spring)',
      },
      keyframes: {
        'banner-glow': {
          '0%, 100%': { opacity: '0.6' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        'banner-glow': 'banner-glow 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
