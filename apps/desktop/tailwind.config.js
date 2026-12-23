/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        border: '#E2E8F0',
        background: '#F5F7FB',
        foreground: '#172554',
        primary: {
          DEFAULT: '#2454D6',
          foreground: '#FFFFFF',
        },
        navy: '#172554',
        muted: {
          DEFAULT: '#EEF2F8',
          foreground: '#64748B',
        },
      },
    },
  },
  plugins: [],
};
