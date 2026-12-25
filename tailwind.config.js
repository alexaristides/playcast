export default {
  content: ['./client/index.html', './client/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      screens: {
        // Fixed, no-scroll "console" lobby: only when the window is both wide and tall enough for it.
        // Phones, short laptop windows and split-screen get a normal scrolling page instead.
        console: { raw: '(min-width: 768px) and (min-height: 600px)' },
        // Room for a side panel next to the main stage (board map + standings).
        wide: { raw: '(min-width: 1024px) and (min-height: 600px)' },
        // Enough height for the full-size podium (a 1080p TV, not a 720p one or a laptop).
        tall: { raw: '(min-height: 860px)' },
      },
      fontFamily: {
        arcade: ['"Titan One"', '"Fredoka"', 'system-ui', 'sans-serif'],
        display: ['"Fredoka"', '"Nunito"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"Nunito"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      animation: {
        'float-slow': 'floatSlow 5s ease-in-out infinite',
        'bounce-soft': 'bounceSoft 2.1s ease-in-out infinite',
        'pulse-glow': 'pulseGlow 2.2s ease-in-out infinite',
        'pop-in': 'popIn 0.36s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
        'wiggle-soft': 'wiggleSoft 2.8s ease-in-out infinite',
      },
      keyframes: {
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        bounceSoft: {
          '0%, 100%': { transform: 'translateY(0px) scale(1)' },
          '50%': { transform: 'translateY(-7px) scale(1.04)' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '0.9', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.035)' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'scale(0.82) translateY(10px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        wiggleSoft: {
          '0%, 100%': { transform: 'rotate(-2deg)' },
          '50%': { transform: 'rotate(2deg)' },
        },
      },
    },
  },
  plugins: [],
};
