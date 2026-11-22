'use client';

// Step 1 of the measuring flow: the address, and on the same page the building it belongs to (map with
// the most likely building preselected). "My house is not on the map" continues without a building:
// Roofit then measures the roof by hand, so the flow goes from the photos straight to the contact form.
import type { BuildingCandidate } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { cn } from '@/lib/cn';
import { formatArea, formatLength } from '@/lib/format';
import { MOCK_ENABLED } from '@/lib/mock/config';
import { pickDefaultBuilding, useBuildings } from '../api/buildings';
import { useFlow } from '../flow-store';
import { AddressAutocomplete } from './AddressAutocomplete';
import { FLOW_PATHS, FlowSteps } from './FlowSteps';

const MAP_SIZE = 'h-[44vh] min-h-[300px] w-full lg:h-[460px]';

function MapPlaceholder() {
  return (
    <div className={cn(MAP_SIZE, 'flex items-center justify-center bg-graphite/10')}>
      <Spinner />
    </div>
  );
}

const BuildingMap = dynamic(() => import('./BuildingMap'), { ssr: false, loading: MapPlaceholder });

function CandidateList({
  items,
  selectedId,
  onSelect,
}: {
  items: readonly BuildingCandidate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('customer.building');
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-xs font-semibold uppercase tracking-label text-ink-muted">
        {t('listLabel')}
      </legend>
      {items.map((b, i) => {
        const selected = b.id === selectedId;
        return (
          <label
            key={b.id}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 transition-colors',
              selected ? 'border-accent bg-soft' : 'border-line bg-surface hover:border-accent/50',
            )}
          >
            <input
              type="radio"
              name="building"
              value={b.id}
              checked={selected}
              onChange={() => onSelect(b.id)}
              className="h-4 w-4 shrink-0 accent-accent"
            />
            <span className="flex flex-col">
              <span className="font-semibold">{t('candidate', { number: i + 1 })}</span>
              <span className="tabular text-sm text-ink-muted">
                {formatArea(b.areaM2)} ·{' '}
                {b.containsAddressPoint
                  ? t('atAddress')
                  : t('distance', { distance: formatLength(b.distanceM) })}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function AddressStep() {
  const t = useTranslations('customer.addressStep');
  const tb = useTranslations('customer.building');
  const tc = useTranslations('common');
  const router = useRouter();
  const { address, buildingId, setAddress, setBuilding, reset, hydrated } = useFlow();
  const buildings = useBuildings(hydrated ? address : null);
  const items = buildings.data ?? [];

  // undefined = nothing clicked yet, so the default pick applies
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const selectedId =
    picked && items.some((b) => b.id === picked) ? picked : pickDefaultBuilding(items, buildingId);
  const empty = buildings.isSuccess && items.length === 0;
  const noBuilding = empty || buildings.isError;

  function next() {
    if (!address) {
      setError(t('chooseAddress'));
      return;
    }
    if (noBuilding) {
      setBuilding(null);
      router.push(FLOW_PATHS.photos);
      return;
    }
    if (!selectedId) {
      setError(tb('chooseFirst'));
      return;
    }
    setBuilding(selectedId);
    router.push(FLOW_PATHS.photos);
  }

  function notOnMap() {
    setBuilding(null);
    router.push(FLOW_PATHS.photos);
  }

  return (
    <div className="flex flex-col gap-8 pb-16 pt-6 sm:pt-10">
      <FlowSteps current="address" />
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">{t('title')}</h1>
        <p className="text-lg text-ink-muted">{t('lead')}</p>
      </div>

      <div className="max-w-2xl">
        <AddressAutocomplete
          value={address}
          onSelect={(a) => {
            setError(null);
            setPicked(undefined);
            setAddress(a);
          }}
          onClear={reset}
          error={address ? null : error}
        />
      </div>

      {address && (
        <section aria-labelledby="building-title" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="building-title" className="font-display text-2xl">
              {tb('title')}
            </h2>
            <p className="max-w-2xl text-ink-muted">{tb('lead')}</p>
          </div>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
            <div className="relative -mx-4 self-start overflow-hidden sm:mx-0 sm:rounded-panel sm:border sm:border-line">
              <BuildingMap
                className={MAP_SIZE}
                center={address}
                buildings={items}
                selectedId={selectedId}
                onSelect={(id) => {
                  setError(null);
                  setPicked(id);
                }}
              />
              {buildings.isPending && (
                <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3">
                  <Spinner className="rounded-full bg-surface/95 px-3 py-1.5 shadow" label={tb('loading')} />
                </div>
              )}
            </div>
            <aside className="flex flex-col gap-4">
              {buildings.isError ? (
                <ErrorState
                  title={tb('error')}
                  description={tb('errorText')}
                  action={
                    <Button size="sm" variant="secondary" onClick={() => void buildings.refetch()}>
                      {tc('actions.retry')}
                    </Button>
                  }
                />
              ) : empty ? (
                <EmptyState title={tb('emptyTitle')} description={tb('emptyText')} />
              ) : items.length > 0 ? (
                <>
                  {!selectedId && <p className="text-sm text-ink-muted">{tb('addressAmbiguous')}</p>}
                  <CandidateList
                    items={items}
                    selectedId={selectedId}
                    onSelect={(id) => {
                      setError(null);
                      setPicked(id);
                    }}
                  />
                  <Button variant="link" className="self-start text-sm underline" onClick={notOnMap}>
                    {tb('notOnMap')}
                  </Button>
                </>
              ) : null}
            </aside>
          </div>
        </section>
      )}

      {address && error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6',
          MOCK_ENABLED && 'pb-12',
        )}
      >
        <Link
          href="/"
          className="inline-flex h-[52px] items-center rounded-full border border-ink/20 px-8 font-semibold hover:border-accent"
        >
          {t('home')}
        </Link>
        <Button
          variant="accent"
          size="lg"
          disabled={!address || (buildings.isPending && !noBuilding)}
          onClick={next}
        >
          {noBuilding ? tb('continueWithout') : t('continue')}
        </Button>
      </div>
    </div>
  );
}
