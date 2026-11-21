import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../test/server';
import { ApiError, createClient, unwrap } from './api';
import { handleAuthError, shouldRetry } from './query';

const api = createClient('http://localhost/api');

describe('unwrap / ApiError (FE-0.2)', () => {
  it('returns data on success', async () => {
    const data = await unwrap(api.GET('/v1/products'));
    expect(data.items.length).toBeGreaterThan(0);
  });

  it('422 becomes an ApiError with field errors', async () => {
    const err = await unwrap(
      api.POST('/v1/roof-requests', {
        body: {
          address: { id: 'ads-3759881', label: 'Pilliroo tn 11', lat: 58.365, lng: 24.572 },
          buildingId: null,
          contact: { name: 'A', email: 'not-an-email' },
          consent: { accepted: true, textVersion: 'privacy-2026-11' },
        },
      }),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const e = err as ApiError;
    expect(e.status).toBe(422);
    expect(e.code).toBe('VALIDATION_FAILED');
    expect(e.fieldErrors).toEqual({
      'contact.name': 'Nimi peab olema vähemalt 2 märki',
      'contact.email': 'Vigane e-posti aadress',
    });
  });

  it('429 carries Retry-After', async () => {
    const err = (await unwrap(
      api.POST('/v1/roof-requests', {
        headers: { 'x-mock-scenario': 'errors' },
        body: {
          address: { id: 'x', label: 'x', lat: 0, lng: 0 },
          buildingId: null,
          contact: { name: 'Test', email: 'test@example.ee' },
          consent: { accepted: true, textVersion: 'v' },
        },
      }),
    ).catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(429);
    expect(err.retryAfterS).toBe(60);
  });

  it('network failure becomes status 0', async () => {
    server.use(http.get('*/v1/products', () => HttpResponse.error()));
    const err = (await unwrap(api.GET('/v1/products')).catch((e: unknown) => e)) as ApiError;
    expect(err.isNetworkError).toBe(true);
  });
});

describe('query defaults', () => {
  it('retries only network errors and 5xx, at most twice', () => {
    expect(shouldRetry(0, new ApiError(0, null))).toBe(true);
    expect(shouldRetry(1, new ApiError(502, null))).toBe(true);
    expect(shouldRetry(2, new ApiError(502, null))).toBe(false);
    expect(shouldRetry(0, new ApiError(404, null))).toBe(false);
    expect(shouldRetry(0, new Error('x'))).toBe(false);
  });

  it('401 on an admin page redirects to login', () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/admin/paringud/1', search: '?tab=map', assign },
    });
    handleAuthError(new ApiError(401, null));
    expect(assign).toHaveBeenCalledWith('/admin/login?next=%2Fadmin%2Fparingud%2F1%3Ftab%3Dmap');
    Object.defineProperty(window, 'location', { configurable: true, value: original });
  });
});
