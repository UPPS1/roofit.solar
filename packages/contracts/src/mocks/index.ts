// @roofit/contracts/mocks — MSW handlers over the shared fixtures.
//   Browser: setupWorker(...handlers).start()   (FE-0.3)
//   Node/tests: setupServer(...handlers).listen()
// Scenario per request: header `x-mock-scenario` or cookie `mock_scenario`
// (happy | needs_manual | failed | slow | empty | errors). Mock login: admin@roofit.test / password123.
export { handlers, handlersByOperation, MOCK_LOGIN, type OperationId } from './handlers';
export { SCENARIOS, SCENARIO_COOKIE, SCENARIO_HEADER, type Scenario } from './scenario';
export { MEASURING_MS, mockControl, QUEUED_MS, REFINING_MS } from './store';
