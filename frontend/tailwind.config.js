/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: '#ffffff',
      black: '#000000',
      // Theme-aware surface tokens (see src/index.css for both palettes)
      ink: v('ink'),
      paper: v('paper'),
      panel: v('panel'),
      raise: v('raise'),
      river: v('river'),
      slate: v('slate'),
      // Risk scale, identical in both themes
      'risk-low': '#5BBFAE',
      'risk-moderate': '#F4C84E',
      'risk-high': '#F28A3A',
      'risk-extreme': '#E23D55',
    },
    extend: {
      fontFamily: {
        heading: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
        sans: ['"Public Sans"', 'system-ui', 'sans-serif'],
        gujarati: ['"Noto Sans Gujarati"', 'sans-serif'],
        devanagari: ['"Noto Sans Devanagari"', 'sans-serif'],
      },
      borderRadius: {
        control: '10px',
        panel: '16px',
      },
      transitionTimingFunction: {
        emphasized: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    },
  },
  plugins: [],
};
