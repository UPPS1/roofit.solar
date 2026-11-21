// Contract plugin (BE-1.3): routes are registered by operationId from openapi.yaml, requests are
// validated before the handler and responses are checked against the documented response.
import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods, RouteHandlerMethod } from 'fastify';
import fp from 'fastify-plugin';
import { openapiDocument } from '@roofit/contracts';
import { NotFoundError, ValidationError, type FieldError } from '../errors';
import { compileSchema, errorsOf, type Validator } from './contract-validator';

export type ContractMode = 'strict' | 'warn' | 'off';

type Parameter = {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required?: boolean;
  schema?: object;
};
type MediaTypes = Record<string, { schema?: object }>;
type Operation = {
  operationId?: string;
  security?: Record<string, string[]>[];
  parameters?: (Parameter | { $ref: string })[];
  requestBody?: { required?: boolean; content?: MediaTypes };
  responses: Record<string, { $ref?: string; content?: MediaTypes }>;
};
type Doc = {
  paths: Record<string, Record<string, Operation>>;
  components: { parameters?: Record<string, Parameter>; responses: Record<string, { content?: MediaTypes }> };
};

const doc = openapiDocument as unknown as Doc;
const esc = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

export type OperationInfo = {
  operationId: string;
  method: HTTPMethods;
  /** OpenAPI path, e.g. /v1/roof-requests/{requestId} */
  path: string;
  /** Fastify path, e.g. /v1/roof-requests/:requestId */
  url: string;
  /** 422 or 400 as documented; 404 where only that is documented (e.g. wrong id/token → 404, BE-4.4). */
  validationStatus: 400 | 404 | 422;
  params: Validator | null;
  query: Validator | null;
  queryArrays: Set<string>;
  body: Validator | null;
  bodyRequired: boolean;
  /** cookieAuth with a documented 401: the staff session is checked before anything else (BE-7.1). */
  requiresStaff: boolean;
  responses: Map<number, { validator: Validator | null; contentType: string | null }>;
};

function resolveParam(p: Parameter | { $ref: string }): Parameter {
  if ('$ref' in p) return doc.components.parameters![p.$ref.split('/').pop()!]!;
  return p;
}

/** Object schema for path or query parameters, with the parameters' own schemas by reference. */
function paramsSchema(path: string, method: string, op: Operation, where: 'path' | 'query') {
  const props: Record<string, object> = {};
  const required: string[] = [];
  (op.parameters ?? []).forEach((raw, i) => {
    const p = resolveParam(raw);
    if (p.in !== where) return;
    const ref =
      '$ref' in raw ? `${raw.$ref}/schema` : `#/paths/${esc(path)}/${method}/parameters/${i}/schema`;
    props[p.name] = { $ref: `openapi${ref}` };
    if (p.required) required.push(p.name);
  });
  if (Object.keys(props).length === 0) return null;
  return { type: 'object', properties: props, required, additionalProperties: where === 'path' };
}

function buildOperations(): Map<string, OperationInfo> {
  const ops = new Map<string, OperationInfo>();
  for (const [path, methods] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      if (!op.operationId) continue;
      const base = `#/paths/${esc(path)}/${method}`;
      const pathSchema = paramsSchema(path, method, op, 'path');
      const querySchema = paramsSchema(path, method, op, 'query');
      const queryArrays = new Set(
        (op.parameters ?? [])
          .map(resolveParam)
          .filter((p) => p.in === 'query' && (p.schema as { type?: unknown } | undefined)?.type === 'array')
          .map((p) => p.name),
      );
      const json = op.requestBody?.content?.['application/json'];
      const responses = new Map<number, { validator: Validator | null; contentType: string | null }>();
      for (const [status, res] of Object.entries(op.responses)) {
        let pointer = `${base}/responses/${status}`;
        let content = res.content;
        if (res.$ref) {
          const name = res.$ref.split('/').pop()!;
          pointer = `#/components/responses/${esc(name)}`;
          content = doc.components.responses[name]?.content;
        }
        const type = content ? Object.keys(content)[0]! : null;
        responses.set(Number(status), {
          contentType: type,
          validator: type ? compileSchema({ $ref: `openapi${pointer}/content/${esc(type)}/schema` }) : null,
        });
      }
      ops.set(op.operationId, {
        operationId: op.operationId,
        method: method.toUpperCase() as HTTPMethods,
        path,
        url: path.replace(/\{([^}]+)\}/g, ':$1'),
        validationStatus: responses.has(422)
          ? 422
          : responses.has(400)
            ? 400
            : responses.has(404)
              ? 404
              : 400,
        params: pathSchema ? compileSchema(pathSchema, { coerce: true }) : null,
        query: querySchema ? compileSchema(querySchema, { coerce: true }) : null,
        queryArrays,
        body: json?.schema
          ? compileSchema({ $ref: `openapi${base}/requestBody/content/application~1json/schema` })
          : null,
        bodyRequired: op.requestBody?.required ?? false,
        requiresStaff: (op.security ?? []).some((s) => 'cookieAuth' in s) && responses.has(401),
        responses,
      });
    }
  }
  return ops;
}

export const operations: Map<string, OperationInfo> = buildOperations();

/** Problem schema for error statuses an operation does not document (5xx, unknown routes). */
const problemValidator = compileSchema({ $ref: 'openapi#/components/schemas/Problem' });

function validateRequest(op: OperationInfo, req: FastifyRequest): void {
  const errors: FieldError[] = [];
  if (op.params) errors.push(...errorsOf(op.params, req.params, 'path'));
  if (op.query) {
    const q = { ...(req.query as Record<string, unknown>) };
    for (const name of op.queryArrays) {
      if (q[name] !== undefined && !Array.isArray(q[name])) q[name] = String(q[name]).split(',');
    }
    errors.push(...errorsOf(op.query, q, 'query'));
    req.query = q; // coerced values
  }
  if (op.body) {
    if (req.body === undefined || req.body === null) {
      if (op.bodyRequired) errors.push({ field: '', message: 'request body is required' });
    } else errors.push(...errorsOf(op.body, req.body, ''));
  }
  if (errors.length) {
    if (op.validationStatus === 404) throw new NotFoundError();
    throw new ValidationError(errors, op.validationStatus);
  }
}

export class ContractViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContractViolation';
  }
}

const problemErrors = (payload: unknown) =>
  errorsOf(problemValidator, payload, '').map((e) => `${e.field || '(body)'} ${e.message}`);

/** Checks a response payload; returns the problems found (empty = conforms). */
export function checkResponse(op: OperationInfo | null, status: number, payload: unknown): string[] {
  // routes outside the contract (/docs, unknown routes): only error responses must be Problems
  if (!op) return status >= 400 ? problemErrors(payload) : [];
  const documented = op.responses.get(status);
  if (!documented) {
    if (status >= 500) return problemErrors(payload);
    return [`${op.operationId} has no documented ${status} response`];
  }
  if (!documented.validator) {
    return payload === undefined || payload === null || payload === ''
      ? []
      : [`${op.operationId} ${status} must have no body`];
  }
  return errorsOf(documented.validator, payload, '').map((e) => `${e.field || '(body)'} ${e.message}`);
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Registers the handler for a contract operation (method and path come from openapi.yaml). */
    operation(operationId: string, handler: RouteHandlerMethod): void;
  }
  interface FastifyContextConfig {
    operationId?: string;
  }
}

export const contractPlugin = fp<{ mode: ContractMode }>(async (app: FastifyInstance, { mode }) => {
  app.decorate(
    'operation',
    function (this: FastifyInstance, operationId: string, handler: RouteHandlerMethod) {
      const op = operations.get(operationId);
      if (!op) throw new Error(`Unknown operationId ${operationId} (not in openapi.yaml)`);
      if (op.requiresStaff && !this.hasDecorator('requireStaff')) {
        throw new Error(`${operationId} is secured (cookieAuth): register authPlugin first`);
      }
      this.route({
        method: op.method,
        url: op.url,
        config: { operationId },
        // authentication before validation: without a session every secured endpoint answers 401
        ...(op.requiresStaff ? { onRequest: this.requireStaff } : {}),
        preValidation: async (req) => validateRequest(op, req),
        handler,
      });
    },
  );

  if (mode === 'off') return;

  app.addHook('preSerialization', async (req: FastifyRequest, reply: FastifyReply, payload: unknown) => {
    const operationId = req.routeOptions.config.operationId;
    const op = operationId ? (operations.get(operationId) ?? null) : null;
    const problems = checkResponse(op, reply.statusCode, payload);
    if (problems.length === 0) return payload;
    const message = `response ${req.method} ${req.url.split('?')[0]} ${reply.statusCode} does not match the contract: ${problems.join('; ')}`;
    if (mode === 'strict' && reply.statusCode < 500) throw new ContractViolation(message);
    req.log.warn({ operationId, status: reply.statusCode, problems }, 'contract violation in response');
    return payload;
  });
});
