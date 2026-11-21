// expectMatchesContract: assert a response's status, content type and body against openapi.yaml. BE-1.4.
import type { LightMyRequestResponse } from 'fastify';
import { checkResponse, operations } from '../../src/plugins/contract';

/**
 * Throws unless `res` has `status` and a body that matches the documented response of `operationId`
 * for that status (problem+json for error responses).
 */
export function expectMatchesContract(
  res: LightMyRequestResponse,
  operationId: string,
  status: number,
): void {
  const op = operations.get(operationId);
  if (!op) throw new Error(`Unknown operationId ${operationId}`);
  if (res.statusCode !== status) {
    throw new Error(`${operationId}: expected status ${status}, got ${res.statusCode}: ${res.body}`);
  }
  const documented = op.responses.get(status);
  const type = String(res.headers['content-type'] ?? '');
  if (documented?.contentType && !type.startsWith(documented.contentType)) {
    throw new Error(`${operationId} ${status}: expected content type ${documented.contentType}, got ${type}`);
  }
  const body = res.body === '' ? undefined : (JSON.parse(res.body) as unknown);
  const problems = checkResponse(op, status, body);
  if (problems.length)
    throw new Error(`${operationId} ${status} does not match the contract:\n  ${problems.join('\n  ')}`);
}
