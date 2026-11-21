// Test helper: validate data against the contract (openapi.yaml → src/generated/openapi.json) with Ajv.
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import doc from '../src/generated/openapi.json';

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(doc, 'openapi');

const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
const cache = new Map<string, ValidateFunction>();

function validator(pointer: string): ValidateFunction {
  let v = cache.get(pointer);
  if (!v) {
    v = ajv.compile({ $ref: `openapi#${pointer}` });
    cache.set(pointer, v);
  }
  return v;
}

function check(v: ValidateFunction, data: unknown, label: string): void {
  if (!v(data))
    throw new Error(
      `${label} does not match the contract:\n${ajv.errorsText(v.errors, { separator: '\n' })}`,
    );
}

/** Validate against components.schemas[name]. */
export function expectSchema(name: string, data: unknown, label = name): void {
  check(validator(`/components/schemas/${escape(name)}`), data, label);
}

type Doc = {
  paths: Record<
    string,
    Record<
      string,
      {
        operationId?: string;
        responses: Record<string, { $ref?: string; content?: Record<string, unknown> }>;
      }
    >
  >;
  components: { responses: Record<string, { content?: Record<string, unknown> }> };
};
const d = doc as unknown as Doc;

export const operationIds: string[] = Object.values(d.paths).flatMap((ops) =>
  Object.values(ops)
    .map((o) => o.operationId)
    .filter((x): x is string => !!x),
);

/** Validate a response body against the documented response of an operation and status. */
export function expectResponse(operationId: string, status: number, body: unknown): void {
  for (const [path, ops] of Object.entries(d.paths)) {
    for (const [method, op] of Object.entries(ops)) {
      if (op.operationId !== operationId) continue;
      const res = op.responses[String(status)];
      if (!res) throw new Error(`${operationId} has no documented ${status} response`);
      let base = `/paths/${escape(path)}/${method}/responses/${status}`;
      let content = res.content;
      if (res.$ref) {
        const name = res.$ref.split('/').pop()!;
        base = `/components/responses/${escape(name)}`;
        content = d.components.responses[name]!.content;
      }
      if (!content) {
        if (body !== null && body !== undefined && body !== '')
          throw new Error(`${operationId} ${status} must have no body`);
        return;
      }
      const type = Object.keys(content)[0]!;
      check(validator(`${base}/content/${escape(type)}/schema`), body, `${operationId} ${status}`);
      return;
    }
  }
  throw new Error(`Unknown operationId ${operationId}`);
}
