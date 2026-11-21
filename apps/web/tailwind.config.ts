import type { Config } from 'tailwindcss';

// Theme (Roofit style: graphite/black, white, one accent) is defined in FE-0.1.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};

export default config;
