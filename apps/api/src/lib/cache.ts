// Small in-memory LRU cache with a TTL (BE-3.2). Enough for one API process; a shared cache
// (Redis) is only worth it once the API runs on several instances.
type Entry<V> = { value: V; expiresAt: number };

export type Cache<V> = {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
  readonly size: number;
};

export function createCache<V>(opts: { max: number; ttlMs: number; now?: () => number }): Cache<V> {
  const { max, ttlMs } = opts;
  const now = opts.now ?? Date.now;
  // a Map keeps insertion order, so the first key is the least recently used
  const entries = new Map<string, Entry<V>>();

  return {
    get(key) {
      const hit = entries.get(key);
      if (hit === undefined) return undefined;
      if (hit.expiresAt <= now()) {
        entries.delete(key);
        return undefined;
      }
      // refresh recency
      entries.delete(key);
      entries.set(key, hit);
      return hit.value;
    },
    set(key, value) {
      entries.delete(key);
      entries.set(key, { value, expiresAt: now() + ttlMs });
      while (entries.size > max) {
        const oldest = entries.keys().next();
        if (oldest.done === true) break;
        entries.delete(oldest.value);
      }
    },
    get size() {
      return entries.size;
    },
  };
}
