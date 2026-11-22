import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FacadeAppearance } from './types';

const FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i;

export function facadeStore(photoStorageDir: string) {
  const dir = join(photoStorageDir, 'facade');
  return {
    async save(requestId: string, body: FacadeAppearance): Promise<void> {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${requestId}.json`), JSON.stringify(body));
    },
    async load(requestId: string): Promise<FacadeAppearance | null> {
      const name = `${requestId}.json`;
      if (!FILE.test(name)) return null;
      try {
        return JSON.parse(await readFile(join(dir, name), 'utf8')) as FacadeAppearance;
      } catch {
        return null;
      }
    },
  };
}
