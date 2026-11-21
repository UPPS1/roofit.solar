// Ajv (JSON Schema 2020-12, as used by OpenAPI 3.1) loaded with the whole contract document.
import Ajv2020Module, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { openapiDocument } from '@roofit/contracts';
import type { FieldError } from '../errors';

// CJS default-export interop under ESM
const Ajv2020 = (Ajv2020Module as unknown as { default?: typeof Ajv2020Module }).default ?? Ajv2020Module;
const addFormats =
  (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ?? addFormatsModule;

export type Validator = ValidateFunction;

function makeAjv(coerceTypes: boolean) {
  const ajv = new Ajv2020({ strict: false, allErrors: true, coerceTypes });
  addFormats(ajv);
  ajv.addSchema(openapiDocument, 'openapi');
  return ajv;
}

const plain = makeAjv(false);
// path and query parameters arrive as strings
const coercing = makeAjv(true);

export function compileSchema(schema: object, opts: { coerce?: boolean } = {}): Validator {
  return (opts.coerce ? coercing : plain).compile(schema);
}

/** Runs a validator and maps Ajv errors to contract `ValidationProblem.errors` (JSON paths like contact.email). */
export function errorsOf(v: Validator, data: unknown, prefix: string): FieldError[] {
  if (v(data)) return [];
  const seen = new Set<string>();
  const out: FieldError[] = [];
  for (const e of v.errors ?? []) {
    const fe = toFieldError(e, prefix);
    const key = `${fe.field}|${fe.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(fe);
    }
  }
  return out;
}

function toFieldError(e: ErrorObject, prefix: string): FieldError {
  const parts = e.instancePath
    .split('/')
    .filter(Boolean)
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (e.keyword === 'required') parts.push((e.params as { missingProperty: string }).missingProperty);
  if (e.keyword === 'additionalProperties')
    parts.push((e.params as { additionalProperty: string }).additionalProperty);
  const field = [prefix, ...parts].filter(Boolean).join('.');
  const message = e.keyword === 'additionalProperties' ? 'is not allowed' : (e.message ?? 'is invalid');
  return { field, message };
}
