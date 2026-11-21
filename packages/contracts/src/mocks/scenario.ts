// Mock scenarios (foundation.md 0.4). Chosen per request by header `x-mock-scenario` or cookie `mock_scenario`.
export const SCENARIOS = ['happy', 'needs_manual', 'failed', 'slow', 'empty', 'errors'] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const SCENARIO_HEADER = 'x-mock-scenario';
export const SCENARIO_COOKIE = 'mock_scenario';

export function scenarioOf(request: Request, cookies: Record<string, string>): Scenario {
  const raw = request.headers.get(SCENARIO_HEADER) ?? cookies[SCENARIO_COOKIE] ?? 'happy';
  return (SCENARIOS as readonly string[]).includes(raw) ? (raw as Scenario) : 'happy';
}
