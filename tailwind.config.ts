import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-display)', 'serif'],
        body: ['var(--font-body)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      colors: {
        void: '#080C12',
        surface: '#101824',
        panel: '#141F2D',
        border: '#202D3C',
        muted: '#8D9BAE',
        accent: '#438BFF',
        'accent-dim': '#2864C8',
        bull: '#20C997',
        bear: '#F06470',
        gold: '#E9A23B',
        'bull-dim': '#0F2F28',
        'bear-dim': '#341A20',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'float': 'float 6s ease-in-out infinite',
        'scan': 'scan 8s linear infinite',
      },
      keyframes: {
        glow: {
          from: { textShadow: '0 0 10px #438BFF, 0 0 20px #438BFF' },
          to: { textShadow: '0 0 20px #438BFF, 0 0 40px #438BFF, 0 0 60px #438BFF' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        scan: {
          '0%': { backgroundPosition: '0% 0%' },
          '100%': { backgroundPosition: '0% 100%' },
        }
      },
      backgroundImage: {
        'grid-pattern': `linear-gradient(rgba(67, 139, 255, 0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(67, 139, 255, 0.03) 1px, transparent 1px)`,
        'radial-glow': 'radial-gradient(ellipse at center, rgba(67, 139, 255, 0.1) 0%, transparent 70%)',
      },
    },
  },
  plugins: [],
}
export default config
