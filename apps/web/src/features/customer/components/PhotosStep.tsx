'use client';

// Step 2: photos of the building (optional, CC-9). They go to the API right away and are linked to the
// request when the customer asks for a quote. FE-11: the photo guide shows where to stand and ties
// each photo to a wall (CC-10). Without a building (not on the map) there is no 3D model:
// Roofit measures by hand, so the next stop is the contact form.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useRequireAddress } from '../use-require-address';
import { CONTACT_PATH } from './ContactStep';
import { FLOW_PATHS, FlowSteps } from './FlowSteps';
import { KnownPhotos } from './KnownPhotos';
import { BuildingPhotoGuide } from './PhotoGuide';

export function PhotosStep() {
  const t = useTranslations('customer.photosStep');
  const tc = useTranslations('common');
  const router = useRouter();
  const { buildingId, photos, addPhotos, ready } = useRequireAddress();

  // The address step decides the building; opened directly, go there first.
  const buildingMissing = ready && buildingId === undefined;
  useEffect(() => {
    if (buildingMissing) router.replace(FLOW_PATHS.address);
  }, [buildingMissing, router]);

  if (!ready || buildingId === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }

  const manual = buildingId === null;
  const ids = !manual && photos?.buildingId === buildingId ? photos.ids : [];

  return (
    <div className="flex max-w-3xl flex-col gap-8 pb-16 pt-6 sm:pt-10">
      <FlowSteps current="photos" />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">{t('title')}</h1>
        <p className="text-lg text-ink-muted">{manual ? t('manualLead') : t('lead')}</p>
      </div>

      {!manual && <KnownPhotos buildingId={buildingId} />}

      {!manual && (
        <BuildingPhotoGuide
          buildingId={buildingId}
          photoCount={ids.length}
          onUploaded={(newIds) => addPhotos(buildingId, newIds)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <Link
          href={FLOW_PATHS.address}
          className="inline-flex h-[52px] items-center rounded-full border border-ink/20 px-8 font-semibold hover:border-accent"
        >
          {tc('actions.back')}
        </Link>
        {manual ? (
          <Button variant="accent" size="lg" onClick={() => router.push(CONTACT_PATH)}>
            {t('continueManual')}
          </Button>
        ) : (
          <Button variant="accent" size="lg" onClick={() => router.push(FLOW_PATHS.model)}>
            {t('generate')}
          </Button>
        )}
      </div>
    </div>
  );
}
