'use client';

// Step 2 (FE-2): confirm the building on the map. Candidates come from GET /v1/buildings; the one with
// the address point inside (else the nearest) is preselected. "Not on the map" continues with
// buildingId = null, and Roofit measures the roof by hand. Below the map: the selected building's roof
// (CC-5) with the same tabs as the admin view.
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
import { knownPhotoUrl, useKnownBuilding } from '../api/known-building';
import { useFlow } from '../flow-store';
import { useRequireAddress } from '../use-require-address';
import { FlowSteps } from './FlowSteps';
import { PhotoUpload } from './PhotoUpload';
import { RoofPreview } from './RoofPreview';

export const CONTACT_PATH = '/paring/kontakt';

const MAP_SIZE = 'h-[58vh] min-h-[320px] w-full lg:h-[560px]';

function MapPlaceholder() {
  return (
    <div className={cn(MAP_SIZE, 'flex items-center justify-center bg-graphite/10')}>
      <Spinner />
    </div>
  );
}

const BuildingMap = dynamic(() => import('./BuildingMap'), { ssr: false, loading: MapPlaceholder });

function Pin({ n, selected }: { n: number; selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-medium',
        selected ? 'bg-accent text-ink' : 'bg-graphite text-paper',
      )}
    >
      {n}
    </span>
  );
}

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
      <legend className="mb-2 font-mono text-xs tracking-label text-ink-muted">{t('listLabel')}</legend>
      {items.map((b, i) => {
        const selected = b.id === selectedId;
        return (
          <label
            key={b.id}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-colors',
              selected ? 'border-accent bg-accent/10' : 'border-line bg-surface hover:border-accent/50',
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
            <Pin n={i + 1} selected={selected} />
            <span className="flex flex-col">
              <span className="font-medium">{t('candidate', { number: i + 1 })}</span>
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

/**
 * CC-9: optional photos first, then the roof (3D, measurements, layout, AI). The AI review starts
 * with the photos, so it can add what the aerial photo does not show.
 */
function KnownPhotos({ buildingId }: { buildingId: string }) {
  const t = useTranslations('customer.building.photos');
  const known = useKnownBuilding(buildingId);
  const photos = known.data?.photos ?? [];
  if (photos.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-4xl italic">{t('knownTitle')}</h2>
      <p className="max-w-3xl text-ink-muted">{t('knownLead')}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="known-building-photos">
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <a
              href={knownPhotoUrl(buildingId, photo.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="block aspect-[4/3] overflow-hidden rounded-panel border border-line bg-ink/5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- API image, no optimiser */}
              <img
                src={knownPhotoUrl(buildingId, photo.id)}
                alt={t('knownAlt', { n: i + 1 })}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RoofSection({ buildingId }: { buildingId: string }) {
  const t = useTranslations('customer.building.photos');
  const tc = useTranslations('common');
  const { photos, addPhotos } = useFlow();
  const known = useKnownBuilding(buildingId);
  const [showRoof, setShowRoof] = useState(false);
  const ids = photos?.buildingId === buildingId ? photos.ids : [];
  const upload = (
    <PhotoUpload
      target={{ kind: 'building', buildingId }}
      photoCount={ids.length}
      onUploaded={(newIds) => addPhotos(buildingId, newIds)}
    />
  );

  if (known.isPending) {
    return (
      <div className="flex justify-center border-t border-line py-16">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }

  if (known.data) {
    return (
      <section className="flex flex-col gap-8 border-t border-line pt-10" data-testid="building-photos">
        <KnownPhotos buildingId={buildingId} />
        <RoofPreview
          buildingId={buildingId}
          photoIds={ids}
          appearance={known.data.facade}
          startOn3d
        />
        <div className="flex flex-col gap-5">
          {upload}
          <p className="max-w-3xl text-sm text-ink-muted">{t('note')}</p>
        </div>
      </section>
    );
  }

  if (showRoof) return <RoofPreview buildingId={buildingId} photoIds={ids} />;
  return (
    <section className="flex flex-col gap-5 border-t border-line pt-10" data-testid="building-photos">
      {upload}
      <p className="max-w-3xl text-sm text-ink-muted">{t('note')}</p>
      <Button variant="accent" trailingArrow className="self-start" onClick={() => setShowRoof(true)}>
        {ids.length > 0 ? t('showRoof') : t('skip')}
      </Button>
    </section>
  );
}

export function BuildingStep() {
  const t = useTranslations('customer.building');
  const tc = useTranslations('common');
  const router = useRouter();
  const { address, buildingId, setBuilding, ready } = useRequireAddress();
  const buildings = useBuildings(ready ? address : null);
  const items = buildings.data ?? [];

  // undefined = the customer hasn't clicked anything yet, so the default pick applies.
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [showChooseError, setShowChooseError] = useState(false);
  const selectedId =
    picked && items.some((b) => b.id === picked) ? picked : pickDefaultBuilding(items, buildingId);

  if (!ready || !address) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }

  function select(id: string) {
    setPicked(id);
    setShowChooseError(false);
  }

  function confirm() {
    if (!selectedId) {
      setShowChooseError(true);
      return;
    }
    setBuilding(selectedId);
    router.push(CONTACT_PATH);
  }

  function notOnMap() {
    setBuilding(null);
    router.push(CONTACT_PATH);
  }

  const empty = buildings.isSuccess && items.length === 0;

  return (
    <div className="flex flex-col gap-6 pb-48 pt-6 sm:pt-10 lg:pb-0">
      <FlowSteps current="building" />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-5xl italic leading-none sm:text-6xl">{t('title')}</h1>
        <p className="max-w-2xl text-lg text-ink-muted">{t('lead')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div className="relative -mx-4 self-start overflow-hidden sm:mx-0 sm:rounded-panel sm:border sm:border-line">
          <BuildingMap
            className={MAP_SIZE}
            center={address}
            buildings={items}
            selectedId={selectedId}
            onSelect={select}
          />
          {buildings.isPending && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3">
              <Spinner className="rounded-full bg-surface/95 px-3 py-1.5 shadow" label={t('loading')} />
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-4">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-xs tracking-label text-ink-muted">{t('addressLabel')}</span>
              <span className="font-medium" data-testid="flow-address">
                {address.label}
              </span>
            </div>
            <Link href="/" className="text-sm underline underline-offset-4 hover:text-accent-strong">
              {t('changeAddress')}
            </Link>
          </div>

          {buildings.isError ? (
            <ErrorState
              title={t('error')}
              description={t('errorText')}
              action={
                <Button size="sm" variant="secondary" onClick={() => void buildings.refetch()}>
                  {tc('actions.retry')}
                </Button>
              }
            />
          ) : empty ? (
            <EmptyState title={t('emptyTitle')} description={t('emptyText')} />
          ) : items.length > 0 ? (
            <div className="flex flex-col gap-3">
              {!selectedId && <p className="text-sm text-ink-muted">{t('addressAmbiguous')}</p>}
              <CandidateList items={items} selectedId={selectedId} onSelect={select} />
            </div>
          ) : null}

          {/* Phones: a bar fixed to the bottom, within thumb reach. Desktop: part of the side panel. */}
          <div
            className={cn(
              'fixed inset-x-0 bottom-0 z-10 flex flex-col gap-2 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur',
              'lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none',
              // Keep the last action above the floating mock badge (mock mode only).
              MOCK_ENABLED && 'pb-16 lg:pb-0',
            )}
          >
            {showChooseError && (
              <p role="alert" className="text-sm text-danger">
                {t('chooseFirst')}
              </p>
            )}
            {empty || buildings.isError ? (
              <Button variant="accent" size="lg" trailingArrow className="w-full" onClick={notOnMap}>
                {t('continueWithout')}
              </Button>
            ) : (
              <>
                <Button
                  variant="accent"
                  size="lg"
                  trailingArrow
                  className="w-full"
                  disabled={buildings.isPending}
                  onClick={confirm}
                >
                  {t('confirm')}
                </Button>
                <Button
                  variant="ghost"
                  className="w-full text-sm underline underline-offset-4"
                  onClick={notOnMap}
                >
                  {t('notOnMap')}
                </Button>
              </>
            )}
          </div>
        </aside>
      </div>

      {selectedId && <RoofSection key={selectedId} buildingId={selectedId} />}
    </div>
  );
}
