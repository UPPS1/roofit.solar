'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApiError } from './api';

/** Retry only network errors and 5xx, at most twice. 4xx are answers, not failures. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < 2 && error instanceof ApiError && (error.isNetworkError || error.status >= 500);
}

/** 401 on an admin page → login, remembering where we were. Customer pages handle errors themselves. */
export function handleAuthError(error: unknown): void {
  if (!(error instanceof ApiError) || error.status !== 401 || typeof window === 'undefined') return;
  const { pathname, search } = window.location;
  if (pathname.startsWith('/admin') && !pathname.startsWith('/admin/login')) {
    window.location.assign(`/admin/login?next=${encodeURIComponent(pathname + search)}`);
  }
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 30_000, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
    queryCache: new QueryCache({ onError: handleAuthError }),
    mutationCache: new MutationCache({ onError: handleAuthError }),
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
