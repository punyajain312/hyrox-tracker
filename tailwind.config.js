/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'),
        surface: v('surface'),
        surface2: v('surface2'),
        line: v('line'),
        text: v('text'),
        muted: v('muted'),
        faint: v('faint'),
        done: v('done'),
        workout: v('workout'),
        remind: v('remind'),
        miss: v('miss'),
        rest: v('rest'),
      },
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', 'sans-serif'] },
      borderRadius: { card: '18px' },
      keyframes: {
        pop: { '0%': { transform: 'scale(.8)' }, '60%': { transform: 'scale(1.12)' }, '100%': { transform: 'scale(1)' } },
        fadeUp: { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
        slideUp: { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
        glow: { '0%, 100%': { opacity: '0.55', transform: 'scale(0.94)' }, '50%': { opacity: '1', transform: 'scale(1.06)' } },
      },
      animation: {
        pop: 'pop .28s ease-out',
        fadeUp: 'fadeUp .25s ease-out',
        slideUp: 'slideUp .28s cubic-bezier(.2,.8,.2,1)',
      },
    },
  },
  plugins: [],
}
