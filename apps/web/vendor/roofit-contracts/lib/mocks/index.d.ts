import { HttpHandler } from 'msw';
import { o as operations } from '../schema.d-NKeabTEn.js';

type OperationId = keyof operations;
/**
 * The mocks' staff account. No working password is built into the package: the hosted web app ships
 * these mocks, so login only succeeds in Vitest, with the password from MOCK_STAFF_PASSWORD.
 */
declare const MOCK_LOGIN: {
    readonly email: "admin@roofit.test";
    readonly password: "";
};
declare const handlersByOperation: Record<OperationId, HttpHandler>;
declare const handlers: HttpHandler[];

declare const SCENARIOS: readonly ["happy", "needs_manual", "failed", "slow", "empty", "errors"];
type Scenario = (typeof SCENARIOS)[number];
declare const SCENARIO_HEADER = "x-mock-scenario";
declare const SCENARIO_COOKIE = "mock_scenario";

/** New requests: queued for 2 s, measuring until 6 s, then final (mvp-plan, foundation 0.4). */
declare const QUEUED_MS = 2000;
declare const MEASURING_MS = 6000;
/** AI refinement (CC-6): queued for 1 s, running until 5 s, then completed. */
declare const REFINING_MS = 5000;
/** Test/dev helpers: reset state, move the clock forward. */
declare const mockControl: {
    reset(): void;
    advance(ms: number): void;
};

export { MEASURING_MS, MOCK_LOGIN, type OperationId, QUEUED_MS, REFINING_MS, SCENARIOS, SCENARIO_COOKIE, SCENARIO_HEADER, type Scenario, handlers, handlersByOperation, mockControl };
