// @roofit/contracts — the only interface between apps/web and apps/api.
// Types are generated from openapi.yaml (`pnpm contract:gen`); never edit src/generated/** by hand.
import createClient, { type ClientOptions } from 'openapi-fetch';
import openapiJson from './generated/openapi.json';
import type { paths } from './generated/schema';

export type { components, operations, paths } from './generated/schema';
export * from './generated/aliases';

/** Parsed OpenAPI document, for request/response validation (backend) and fixture tests. */
export const openapiDocument: Record<string, unknown> = openapiJson;

/** Contract version (`info.version` in openapi.yaml). */
export const CONTRACT_VERSION: string = openapiJson.info.version;

/**
 * Typed fetch client for the API. The web app uses `createApiClient('/api')`
 * (Next rewrites /api/* to the backend); tests and scripts can pass a full URL.
 */
export function createApiClient(baseUrl: string, options: Omit<ClientOptions, 'baseUrl'> = {}) {
  return createClient<paths>({ baseUrl, ...options });
}

export type ApiClient = ReturnType<typeof createApiClient>;
