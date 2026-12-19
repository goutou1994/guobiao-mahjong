/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        jade: {
          50: '#eefaf5',
          100: '#d5f3e6',
          200: '#aee6d0',
          300: '#7ad3b3',
          400: '#45b991',
          500: '#229d76',
          600: '#147e5f',
          700: '#10654d',
          800: '#0f503f',
          900: '#0d4234',
        },
      },
    },
  },
  plugins: [],
};
