/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef9f4',
          100: '#d5f1e3',
          200: '#aee2cb',
          300: '#7acdad',
          400: '#45b28b',
          500: '#23956f',
          600: '#167758',
          700: '#125f47',
          800: '#104c3a',
          900: '#0f3f31'
        },
        gold: {
          400: '#e5a93c',
          500: '#c88a1e',
          600: '#a36c12'
        }
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        serif: ['"Be Vietnam Pro"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif']
      }
    }
  },
  plugins: []
};
