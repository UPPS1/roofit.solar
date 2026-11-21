// @ts-check
// Root ESLint config: lints root-level files only. Packages lint themselves via `turbo run lint`.
import base from './eslint.base.mjs';

export default [
  { ignores: ['apps/**', 'packages/**', 'tools/**', 'docs/prototypes/**', 'spikes/**'] },
  ...base,
];
