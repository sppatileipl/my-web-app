export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Built around the blue of the company logo (#0055B8). The "sky" classes used on every screen follow it.
        sky: {
          50: '#eff6fd', 100: '#dbeafa', 200: '#b9d6f5', 300: '#86b8ec', 400: '#4a93df',
          500: '#1f74cf', 600: '#0a63c4', 700: '#0055b8', 800: '#004593', 900: '#073a75', 950: '#06254b',
        },
        brand: { navy: '#0b2545' },
      },
    },
  },
  plugins: [],
};
