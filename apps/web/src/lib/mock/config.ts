/** Mock mode (FE-0.3): `NEXT_PUBLIC_API_MOCK=1` → MSW answers every API call in the browser. */
export const MOCK_ENABLED = process.env.NEXT_PUBLIC_API_MOCK === '1';

// Kept in sync with @roofit/contracts/mocks (not imported here so production bundles stay MSW-free).
export const MOCK_SCENARIOS = ['happy', 'needs_manual', 'failed', 'slow', 'empty', 'errors'] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];
export const MOCK_SCENARIO_COOKIE = 'mock_scenario';

export function readScenario(): MockScenario {
  if (typeof document === 'undefined') return 'happy';
  const m = document.cookie.match(new RegExp(`(?:^|; )${MOCK_SCENARIO_COOKIE}=([^;]+)`));
  const v = m?.[1] ?? 'happy';
  return (MOCK_SCENARIOS as readonly string[]).includes(v) ? (v as MockScenario) : 'happy';
}

export function writeScenario(s: MockScenario): void {
  document.cookie = `${MOCK_SCENARIO_COOKIE}=${s}; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`;
}

/** `?mock=<scenario>` in the URL wins and is remembered in the cookie. */
export function applyScenarioFromUrl(): void {
  const s = new URLSearchParams(window.location.search).get('mock');
  if (s && (MOCK_SCENARIOS as readonly string[]).includes(s)) writeScenario(s as MockScenario);
}
