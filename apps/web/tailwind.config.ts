import type { Config } from 'tailwindcss';

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

// Tokens live in src/app/globals.css (docs/design/README.md).
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: token('paper'),
        surface: token('surface'),
        soft: token('soft'),
        ink: { DEFAULT: token('ink'), muted: token('ink-muted') },
        line: token('line'),
        graphite: token('graphite'),
        accent: { DEFAULT: token('accent'), strong: token('accent-strong') },
        success: token('success'),
        warning: token('warning'),
        danger: token('danger'),
        info: token('info'),
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        // House X has no monospace face: labels and ids use the text face (numbers stay tabular)
        mono: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        panel: '1.25rem',
      },
      letterSpacing: {
        label: '0.04em',
      },
    },
  },
  plugins: [],
};

export default config;
