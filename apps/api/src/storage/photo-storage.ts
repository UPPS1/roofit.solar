// Where customer photos (CC-7) are kept. Behind an interface so production can move to object storage
// without touching the routes or the refine-roof job; development and the API use a local directory
// (PHOTO_STORAGE_DIR), tests an in-memory map.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

export type PhotoStorage = {
  put(key: string, data: Buffer): Promise<void>;
  /** Null when there is no such file (deleted or never written). */
  get(key: string): Promise<Buffer | null>;
  /** Deleting a missing file is not an error. */
  delete(key: string): Promise<void>;
};

/** `<requestId>/<photoId>.jpg`: only generated ids, never anything from the client. */
const KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;

export function photoKey(requestId: string, photoId: string): string {
  const key = `${requestId}/${photoId}.jpg`;
  if (!KEY.test(key)) throw new Error(`invalid photo key ${key}`);
  return key;
}

function checkKey(key: string): void {
  if (!KEY.test(key)) throw new Error(`invalid photo key ${key}`);
}

export function createLocalPhotoStorage(dir: string): PhotoStorage {
  const root = resolve(dir);
  const pathOf = (key: string) => {
    checkKey(key);
    const path = resolve(join(root, key));
    if (!path.startsWith(root + sep)) throw new Error(`photo key outside the storage: ${key}`);
    return path;
  };
  return {
    async put(key, data) {
      const path = pathOf(key);
      await mkdir(dirname(path), { recursive: true });
      // owner-only: the files are personal data
      await writeFile(path, data, { mode: 0o600 });
    },
    async get(key) {
      try {
        return await readFile(pathOf(key));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    async delete(key) {
      await rm(pathOf(key), { force: true });
    },
  };
}

export function createMemoryPhotoStorage(): PhotoStorage & { readonly files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  return {
    files,
    async put(key, data) {
      checkKey(key);
      files.set(key, Buffer.from(data));
    },
    async get(key) {
      checkKey(key);
      return files.get(key) ?? null;
    },
    async delete(key) {
      checkKey(key);
      files.delete(key);
    },
  };
}
