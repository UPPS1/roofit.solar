// Vitest environment: jsdom, but with Node's own AbortController, AbortSignal, FormData, File and Blob.
// Node 24's fetch (undici 7) accepts only its own AbortSignal and throws on jsdom's, so every
// request that React Query sends (it always passes a signal) failed before MSW could answer it.
// Node 22 checked the signal by shape and accepted jsdom's, so this only shows up on Node >= 24.
// The same goes for a multipart body: Node 24's fetch does not read jsdom's FormData/File (AI-2 photos).
import { builtinEnvironments, type Environment } from 'vitest/environments';

const environment: Environment = {
  name: 'jsdom-node-abort',
  transformMode: 'web',
  async setup(global, options) {
    const { AbortController, AbortSignal, FormData, File, Blob } = global as typeof globalThis;
    const env = await builtinEnvironments.jsdom.setup(global, options);
    Object.assign(global, { AbortController, AbortSignal, FormData, File, Blob });
    return env;
  },
};

export default environment;
