'use client';

// Optional photo step on the status page (AI-2, CC-7). The customer may add up to 10 photos of their
// roof; the AI agent uses them as extra evidence next to the orthophoto. Clearly voluntary, and the
// photos are personal data: nothing is sent without the consent tick.
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ApiError } from '@/lib/api';
import { MAX_PHOTO_BYTES, MAX_PHOTOS, useUploadPhotos, type PhotoTarget } from '../api/photos';

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;
/** The API's default RETENTION_MONTHS: photos are deleted with the request's data. */
const RETENTION_MONTHS = 24;
const IMAGE_TYPES = /^image\/(jpeg|png|webp|heic|heif)$/;
const IMAGE_NAMES = /\.(jpe?g|png|webp|heic|heif)$/i;
const SERVER_ERRORS = [
  'PHOTO_LIMIT_REACHED',
  'PHOTO_TOO_LARGE',
  'PHOTO_TYPE_UNSUPPORTED',
  'RATE_LIMITED',
] as const;
type ServerError = (typeof SERVER_ERRORS)[number];
const isServerError = (code: string | undefined): code is ServerError =>
  (SERVER_ERRORS as readonly string[]).includes(code ?? '');

type Picked = { file: File; url: string };

function Preview({ items, onRemove }: { items: Picked[]; onRemove: (i: number) => void }) {
  const t = useTranslations('customer.status.photos');
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" data-testid="photo-previews">
      {items.map((p, i) => (
        <li key={p.url} className="relative aspect-square overflow-hidden rounded-panel border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL, no optimisation */}
          <img src={p.url} alt="" className="h-full w-full object-cover" />
          <button
            type="button"
            onClick={() => onRemove(i)}
            aria-label={t('remove', { name: p.file.name })}
            className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-ink/80 text-paper hover:bg-ink"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PhotoUpload({
  target,
  photoCount,
  onUploaded,
}: {
  /** The sent request (status page) or the building (building step, CC-9). */
  target: PhotoTarget;
  /** Photos already on the request (PublicRoofRequest.photoCount). */
  photoCount: number;
  /** CC-9: the ids of the photos just stored. */
  onUploaded?: (ids: string[]) => void;
}) {
  const t = useTranslations('customer.status.photos');
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUploadPhotos(target);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [stored, setStored] = useState(photoCount);

  useEffect(() => setStored((s) => Math.max(s, photoCount)), [photoCount]);
  // free the preview URLs
  const urls = useMemo(() => picked.map((p) => p.url), [picked]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const room = Math.max(0, MAX_PHOTOS - stored);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = ''; // the same file can be picked again after removing it
    setPickError(null);
    upload.reset();
    const next: Picked[] = [...picked];
    for (const file of files) {
      if (!IMAGE_TYPES.test(file.type) && !IMAGE_NAMES.test(file.name)) {
        setPickError(t('errors.notImage', { name: file.name }));
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setPickError(t('errors.tooLarge', { name: file.name }));
        continue;
      }
      if (next.length >= room) {
        setPickError(t('errors.tooMany', { max: room }));
        break;
      }
      next.push({ file, url: URL.createObjectURL(file) });
    }
    setPicked(next);
  }

  function onSend() {
    if (!consent) {
      setConsentError(true);
      return;
    }
    upload.mutate(
      picked.map((p) => p.file),
      {
        onSuccess: (res) => {
          // a building-step upload answers with the photos of this upload only
          setStored((s) => (target.kind === 'building' ? s + res.photoCount : res.photoCount));
          setPicked([]);
          onUploaded?.(res.items.map((i) => i.id));
        },
      },
    );
  }

  const serverError = upload.error
    ? (() => {
        const code = upload.error instanceof ApiError ? upload.error.code : undefined;
        return t(`errors.${isServerError(code) ? code : 'generic'}`, { max: MAX_PHOTOS });
      })()
    : null;

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      className="flex flex-col gap-4 rounded-panel border border-ink/80 bg-surface p-5 sm:p-6"
      data-testid="photo-upload"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={`${inputId}-title`} className="font-display text-3xl italic leading-none">
          {t('title')}
        </h2>
        <Badge tone="neutral">{t('optional')}</Badge>
      </div>
      <p className="max-w-2xl text-ink-muted">{t('lead', { max: MAX_PHOTOS })}</p>

      {stored > 0 && (
        <p role="status" className="border-l-2 border-success bg-success/5 px-4 py-3">
          {t('done', { count: stored })}{' '}
          {room > 0 ? t('remaining', { count: room }) : t('limitReached', { max: MAX_PHOTOS })}
        </p>
      )}

      {room > 0 && (
        <>
          <p className="max-w-2xl text-sm text-ink-muted">{t('tips')}</p>
          {picked.length > 0 && (
            <Preview items={picked} onRemove={(i) => setPicked(picked.filter((_, j) => j !== i))} />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={onPick}
              data-testid="photo-input"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={picked.length >= room || upload.isPending}
            >
              {picked.length > 0 ? t('chooseMore') : t('choose')}
            </Button>
            {picked.length > 0 && (
              <span className="text-sm text-ink-muted">{t('selected', { count: picked.length })}</span>
            )}
          </div>
          {pickError && (
            <p role="alert" className="text-sm text-danger">
              {pickError}
            </p>
          )}
          {picked.length > 0 && (
            <>
              <Checkbox
                checked={consent}
                onChange={(e) => {
                  setConsent(e.target.checked);
                  if (e.target.checked) setConsentError(false);
                }}
                error={consentError ? t('consentRequired') : undefined}
                label={t.rich('consent', {
                  months: RETENTION_MONTHS,
                  link: (chunks) =>
                    PRIVACY_URL ? (
                      <a
                        href={PRIVACY_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 hover:text-accent-strong"
                      >
                        {chunks}
                      </a>
                    ) : (
                      chunks
                    ),
                })}
              />
              <div className="flex flex-col items-start gap-2">
                <Button onClick={onSend} loading={upload.isPending}>
                  {upload.isPending ? t('sending') : t('send')}
                </Button>
                {serverError && (
                  <p role="alert" className="text-sm text-danger">
                    {serverError}
                  </p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
