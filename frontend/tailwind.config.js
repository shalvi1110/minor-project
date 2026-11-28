/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ink: '#22303A',
      paper: '#F2F4F3',
      river: '#C9D6DB',
      slate: '#5E7079',
      'risk-low': '#BFD8D2',
      'risk-moderate': '#F2C75C',
      'risk-high': '#E07B39',
      'risk-extreme': '#A4243B',
    },
    extend: {
      fontFamily: {
        heading: ['"Bricolage Grotesque"', 'sans-serif'],
        sans: ['"Public Sans"', 'sans-serif'],
        gujarati: ['"Noto Sans Gujarati"', 'sans-serif'],
        devanagari: ['"Noto Sans Devanagari"', 'sans-serif'],
      },
      borderRadius: {
        control: '6px',
      },
    },
  },
  plugins: [],
};

