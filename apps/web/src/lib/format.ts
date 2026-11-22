// Number formatting for the UI (docs/domain/roof-measurements.md §2). The API returns unrounded
// numbers; only the UI rounds: length 0.1 m · area 0.1 m² · angle 1° · kWp 0.01 · kWh whole.
// Estonian format: comma as decimal mark, (no-break) space between thousands.

// English (second language) uses a decimal point; set once per render by the providers.
let numberLocale = 'et-EE';
export function setNumberLocale(locale: string): void {
  numberLocale = locale;
}

const cache = new Map<string, Intl.NumberFormat>();
function nf(digits: number): Intl.NumberFormat {
  const key = `${numberLocale}:${digits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(numberLocale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    cache.set(key, f);
  }
  return f;
}

const DASH = '—';
const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

export function formatNumber(n: number | null | undefined, digits = 0): string {
  return ok(n) ? nf(digits).format(n) : DASH;
}

/** 92.376 → "92,4 m²" */
export function formatArea(m2: number | null | undefined): string {
  return ok(m2) ? `${nf(1).format(m2)} m²` : DASH;
}

/** 4.6188 → "4,6 m" */
export function formatLength(m: number | null | undefined): string {
  return ok(m) ? `${nf(1).format(m)} m` : DASH;
}

/** 22.81 → "23°" */
export function formatAngle(deg: number | null | undefined): string {
  return ok(deg) ? `${nf(0).format(deg)}°` : DASH;
}

/** 3.42 → "3,42 kWp" */
export function formatKwp(kwp: number | null | undefined): string {
  return ok(kwp) ? `${nf(2).format(kwp)} kWp` : DASH;
}

/** 10896.2 → "10 896 kWh" (no-break space as thousands separator) */
export function formatKwh(kwh: number | null | undefined): string {
  return ok(kwh) ? `${nf(0).format(kwh)} kWh` : DASH;
}

/** Whole count, e.g. panels. */
export function formatCount(n: number | null | undefined): string {
  return formatNumber(n, 0);
}
