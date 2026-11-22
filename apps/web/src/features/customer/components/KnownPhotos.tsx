'use client';

// Photos that ship with one known building (the API's known-appearance). Nothing for other buildings.
import { useTranslations } from 'next-intl';
import { knownPhotoUrl, useKnownBuilding } from '../api/known-building';

export function KnownPhotos({ buildingId }: { buildingId: string }) {
  const t = useTranslations('customer.photosStep');
  const known = useKnownBuilding(buildingId);
  const photos = known.data?.photos ?? [];
  if (photos.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" data-testid="known-building-photos">
      <h2 className="font-display text-3xl">{t('knownTitle')}</h2>
      <p className="text-ink-muted">{t('knownLead')}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
    </section>
  );
}
