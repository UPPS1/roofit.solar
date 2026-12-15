import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../test/server';
import { ApiError, createClient, unwrap } from './api';
import { handleAuthError, shouldRetry } from './query';

const api = createClient('http://localhost/api');

describe('unwrap / ApiError (FE-0.2)', () => {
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
