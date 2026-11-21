'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useFlow } from './flow-store';

/**
 * Flow pages after step 1 need an address. Opened directly (or in a new tab) they send the customer
 * back to /. `ready` turns true once the flow state is restored and has an address.
 */
export function useRequireAddress() {
  const router = useRouter();
  const flow = useFlow();
  const missing = flow.hydrated && !flow.address;
  useEffect(() => {
    if (missing) router.replace('/');
  }, [missing, router]);
  return { ...flow, ready: flow.hydrated && !!flow.address };
}
