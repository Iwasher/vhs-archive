/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gallery: {
          bg: '#121212',
          surface: '#191919',
          panel: '#1d1d1d',
          border: 'rgba(240, 237, 230, 0.22)',
          text: '#f0ede6',
          muted: '#9b968c',
          accent: '#c9382a',
          accentHover: '#df4535',
        },
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
