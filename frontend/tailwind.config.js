/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        void: '#050806',
        panel: '#0B120D',
        'panel-raised': '#101A13',
        accent: '#76B900',
        'accent-soft': '#9FE050',
        glow: '#E8FFFA',
        ink: '#F2F4F2',
        muted: '#8FA394',
      },
      fontFamily: {
        display: ['"Chakra Petch"', 'sans-serif'],
        body: ['"Manrope Variable"', 'sans-serif'],
        mono: ['"Manrope Variable"', 'monospace'],
      },
      boxShadow: {
        focus: '0 0 0 3px #76B900, 0 0 30px 4px rgba(118,185,0,0.45)',
      },
    },
  },
  plugins: [],
};
