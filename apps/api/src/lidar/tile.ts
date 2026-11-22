// ALS tile naming used by the Land Board 1:2000 map sheets.
// Sheet id = f"{floor(northing_m/1000) - 6000}{floor(easting_m/1000)}", e.g. N 6473202, E 659242 → 473659.
import { join } from 'node:path';
import { homedir } from 'node:os';

export function sheetId(eastM: number, northM: number): string {
  const northKm = Math.floor(northM / 1000);
  const eastKm = Math.floor(eastM / 1000);
  return `${northKm - 6000}${eastKm}`;
}

/** `als_aasta` is "2024 madal" or "2021 kevad". The flight word is the file suffix. */
export function parseAlsYear(alsYear: string | null | undefined): { year: string; flight: string } | null {
  const match = /^(\d{4})\s+(\S+)/.exec(alsYear?.trim() ?? '');
  if (!match) return null;
  return { year: match[1]!, flight: match[2]! };
}

export function lazFileName(
  eastM: number,
  northM: number,
  alsYear: string | null | undefined,
): string | null {
  const parsed = parseAlsYear(alsYear);
  if (!parsed) return null;
  return `${sheetId(eastM, northM)}_${parsed.year}_${parsed.flight}.laz`;
}

/** Downloaded LAZ tiles. Not in the repo. */
export function lazCacheDir(): string {
  const base = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  return join(base, 'roofit-laz');
}
