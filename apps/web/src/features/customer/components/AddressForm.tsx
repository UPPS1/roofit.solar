'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { useFlow } from '../flow-store';
import { AddressAutocomplete } from './AddressAutocomplete';

export const BUILDING_PATH = '/paring/hoone';

/** Home page form: pick an address → it goes into the flow state → building page (FE-1.3). */
export function AddressForm() {
  const t = useTranslations('customer.home');
  const router = useRouter();
  const { address, setAddress, reset } = useFlow();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!address) {
      setError(t('chooseAddress'));
      return;
    }
    router.push(BUILDING_PATH);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <AddressAutocomplete
        value={address}
        onSelect={(a) => {
          setError(null);
          setAddress(a);
          router.prefetch(BUILDING_PATH);
        }}
        onClear={reset}
        error={error}
      />
      <Button
        type="submit"
        variant="accent"
        size="lg"
        trailingArrow
        className="w-full sm:w-auto sm:self-start [&>svg]:text-ink"
      >
        {t('submit')}
      </Button>
    </form>
  );
}
