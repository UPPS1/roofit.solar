'use client';

// FE-11.2, FE-11.4: the photo guide on the building step and on the status page (roadmap D). The customer walks around the house
// with the plan: one spot at a time, the phone's camera opens, the photo is checked (sharpness,
// light) and tied to a wall: by the phone's position and compass when allowed, by the spot
// otherwise, or by the customer when the phone saw another wall. Each photo is sent with that
// information (CC-10 `captures`), so the AI knows which side of the house it shows.
import type { GeoJsonPolygon, RoofPhotoCapture } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Spinner } from '@/components/ui/Spinner';
import { ApiError } from '@/lib/api';
import { useBuildingRoof } from '../api/building-roof';
import { MAX_PHOTO_BYTES, MAX_PHOTOS, useUploadPhotos, type PhotoTarget } from '../api/photos';
import { checkPhoto, type QualityReport } from '../capture/quality';
import { useDeviceReading, type SensorStatus } from '../capture/sensors';
import { guessSide, matchesSpot, type DeviceReading, type SideGuess } from '../capture/side';
import { captureSpots, headingOff, type CaptureSpot } from '../capture/spots';
import { bearingDeg, compassOf, wallsOf, type PlanFrame, type Wall } from '../capture/walls';
import { CapturePlan } from './CapturePlan';
import { GuideSteps } from './GuideSteps';
import { PhotoUpload } from './PhotoUpload';

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;
const RETENTION_MONTHS = 24;
const SERVER_ERRORS = [
  'PHOTO_LIMIT_REACHED',
  'PHOTO_TOO_LARGE',
  'PHOTO_TYPE_UNSUPPORTED',
  'RATE_LIMITED',
] as const;
const isServerError = (code: string | undefined): code is (typeof SERVER_ERRORS)[number] =>
  (SERVER_ERRORS as readonly string[]).includes(code ?? '');
/** Closer than this to the spot counts as "there" (phone GPS is rarely better). */
const HERE_M = 4;
/** Heading within this of the spot's counts as aimed. */
const AIMED_DEG = 12;

type Shot = {
  key: string;
  /** The spot this photo is for; undefined for an extra photo. */
  spot?: CaptureSpot;
  file: File;
  url: string;
  quality: QualityReport | null;
  guess: SideGuess | null;
  reading: DeviceReading;
  /** The walls the photo is tied to and how; null while the customer must choose. */
  side: { wallIds: string[]; source: 'guide' | 'device' | 'customer' } | null;
  sent: boolean;
};

function midBearing(a: number, b: number): number {
  const ra = (a * Math.PI) / 180;
  const rb = (b * Math.PI) / 180;
  return bearingDeg(Math.sin(ra) + Math.sin(rb), Math.cos(ra) + Math.cos(rb));
}

/** CC-10 capture info of one shot. */
export function captureOf(shot: Shot, walls: Wall[]): RoofPhotoCapture {
  const byId = new Map(walls.map((w) => [w.id, w]));
  const chosen = (shot.side?.wallIds ?? []).map((id) => byId.get(id)).filter((w): w is Wall => !!w);
  const r = shot.reading;
  const camera = {
    ...(r.position ? { position: r.position } : {}),
    ...(r.accuracyM !== undefined ? { accuracyM: Math.round(r.accuracyM * 10) / 10 } : {}),
    ...(r.headingDeg !== undefined ? { headingDeg: (Math.round(r.headingDeg * 10) / 10) % 360 } : {}),
    ...(r.pitchDeg !== undefined ? { pitchDeg: Math.round(r.pitchDeg * 10) / 10 } : {}),
  };
  const facing =
    chosen.length === 2
      ? midBearing(chosen[0]!.facingDeg, chosen[1]!.facingDeg)
      : chosen.length === 1
        ? chosen[0]!.facingDeg
        : undefined;
  const kind = shot.spot?.kind ?? 'other';
  return {
    kind: kind === 'wall' && chosen.length === 2 ? 'corner' : kind,
    ...(shot.spot ? { spotId: shot.spot.id } : {}),
    ...(chosen.length
      ? { walls: chosen.map((w) => ({ type: 'LineString' as const, coordinates: w.line })) }
      : {}),
    ...(facing !== undefined ? { facingDeg: (Math.round(facing * 10) / 10) % 360 } : {}),
    ...(chosen.length ? { sideSource: shot.side!.source } : {}),
    ...(Object.keys(camera).length ? { camera } : {}),
    ...(shot.quality?.warnings.length ? { qualityWarnings: shot.quality.warnings } : {}),
  };
}

/** Distance in metres between two [lon, lat] points through the plan frame. */
function metresBetween(frame: PlanFrame, a: [number, number], b: [number, number]): number {
  const p = frame.toPlan(a);
  const q = frame.toPlan(b);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

/** Building step (CC-9): loads the building's roof for its footprint. */
export function BuildingPhotoGuide({
  buildingId,
  photoCount,
  onUploaded,
}: {
  buildingId: string;
  /** Photos already stored for this building in the flow. */
  photoCount: number;
  onUploaded: (ids: string[]) => void;
}) {
  const t = useTranslations('customer.photoGuide');
  const tc = useTranslations('common');
  const roof = useBuildingRoof(buildingId);
  if (roof.isPending)
    return (
      <div className="flex justify-center py-10">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  const footprint = roof.data?.measurement.building.footprint ?? null;
  return (
    <div className="flex flex-col gap-3">
      {!hasPlan(footprint) && <p className="text-sm text-ink-muted">{t('roofMissing')}</p>}
      <PhotoGuide
        target={{ kind: 'building', buildingId }}
        footprint={footprint}
        photoCount={photoCount}
        onUploaded={onUploaded}
      />
    </div>
  );
}

const hasPlan = (footprint: GeoJsonPolygon | null | undefined): footprint is GeoJsonPolygon =>
  (footprint?.coordinates[0]?.length ?? 0) >= 4;

/**
 * The guide for any photo target. Without a footprint (no 3D data, manual review) there is no plan,
 * and the plain uploader is shown instead.
 */
export function PhotoGuide({
  target,
  footprint,
  photoCount,
  onUploaded,
}: {
  target: PhotoTarget;
  footprint: GeoJsonPolygon | null | undefined;
  /** Photos already stored for the target. */
  photoCount: number;
  onUploaded?: (ids: string[]) => void;
}) {
  if (!hasPlan(footprint))
    return <PhotoUpload target={target} photoCount={photoCount} onUploaded={onUploaded} />;
  return <GuideBody target={target} footprint={footprint} photoCount={photoCount} onUploaded={onUploaded} />;
}

function GuideBody({
  target,
  footprint,
  photoCount,
  onUploaded,
}: {
  target: PhotoTarget;
  footprint: GeoJsonPolygon;
  photoCount: number;
  onUploaded?: (ids: string[]) => void;
}) {
  const t = useTranslations('customer.photoGuide');
  const tPhotos = useTranslations('customer.status.photos'); // upload errors are the same as there
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { walls, frame } = useMemo(() => wallsOf(footprint), [footprint]);
  // The plan is made once: photos already stored use up the budget of 10.
  const [budget] = useState(() => Math.max(0, MAX_PHOTOS - photoCount));
  const spots = useMemo(() => captureSpots(walls, frame, budget), [walls, frame, budget]);
  const sensors = useDeviceReading();
  const upload = useUploadPhotos(target);

  const [shots, setShots] = useState<Shot[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>(spots[0]?.id);
  const [pending, setPending] = useState<{ spot?: CaptureSpot } | null>(null);
  const [picking, setPicking] = useState<string | null>(null); // shot key whose wall list is open
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [stored, setStored] = useState(photoCount);
  const [extraCount, setExtraCount] = useState(0);

  // free preview URLs when shots go away
  const urls = useMemo(() => shots.map((s) => s.url), [shots]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const wallById = useMemo(() => new Map(walls.map((w) => [w.id, w])), [walls]);
  const wallName = (id: string) => {
    const w = wallById.get(id);
    return w ? `${t(`wallName.${compassOf(w.facingDeg)}`)} (${id})` : id;
  };
  const wallsLabel = (ids: string[]) => ids.map(wallName).join(' + ');
  const spotTitle = (s: CaptureSpot) =>
    s.kind === 'corner'
      ? t('spotTitle.corner', { order: s.order, corner: t(`cornerName.${compassOf(s.facingDeg)}`) })
      : t(`spotTitle.${s.kind}`, { order: s.order, wall: wallName(s.wallIds[0]!) });

  const shotFor = (spotId: string) => shots.find((s) => s.spot?.id === spotId);
  const doneIds = useMemo(() => new Set(shots.flatMap((s) => (s.spot ? [s.spot.id] : []))), [shots]);
  const unsent = shots.filter((s) => !s.sent);
  const room = Math.max(0, MAX_PHOTOS - stored - unsent.length);
  const active = spots.find((s) => s.id === activeId);

  function openCamera(spot?: CaptureSpot) {
    setPickError(null);
    upload.reset();
    setPending({ spot });
    inputRef.current?.click();
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = pending;
    setPending(null);
    if (!file || !target) return;
    if (file.size > MAX_PHOTO_BYTES) {
      setPickError(t('quality.low_resolution'));
      return;
    }
    const reading = sensors.snapshot();
    const quality = await checkPhoto(file);
    const guess = guessSide(walls, frame, reading);
    let side: Shot['side'];
    if (target.spot) {
      if (!guess) side = { wallIds: target.spot.wallIds, source: 'guide' };
      else if (matchesSpot(guess, target.spot)) side = { wallIds: target.spot.wallIds, source: 'device' };
      else side = null; // the customer decides
    } else {
      side = guess && guess.confidence >= 0.5 ? { wallIds: guess.wallIds, source: 'device' } : null;
    }
    const key = target.spot ? target.spot.id : `X${extraCount + 1}`;
    if (!target.spot) setExtraCount((n) => n + 1);
    const shot: Shot = {
      key,
      spot: target.spot,
      file,
      url: URL.createObjectURL(file),
      quality,
      guess,
      reading,
      // an extra photo without a confident guess is sent without a wall
      side: target.spot ? side : (side ?? { wallIds: [], source: 'guide' }),
      sent: false,
    };
    setShots((list) => [...list.filter((s) => s.key !== key), shot]);
    // next spot that has no photo yet
    if (target.spot && shot.side) {
      const next = spots.find(
        (s) => s.order > target.spot!.order && !shotFor(s.id) && s.id !== target.spot!.id,
      );
      if (next) setActiveId(next.id);
    }
  }

  function chooseSide(key: string, wallIds: string[]) {
    setShots((list) =>
      list.map((s) => (s.key === key ? { ...s, side: { wallIds, source: 'customer' } } : s)),
    );
    setPicking(null);
  }

  function remove(key: string) {
    setShots((list) => list.filter((s) => s.key !== key));
  }

  function onSend() {
    if (!consent) {
      setConsentError(true);
      return;
    }
    if (unsent.some((s) => s.side === null)) {
      setPickError(t('chooseSide'));
      return;
    }
    const batch = unsent;
    upload.mutate(
      batch.map((s) => ({ file: s.file, capture: captureOf(s, walls) })),
      {
        onSuccess: (res) => {
          // a building-step upload answers with this upload's photos, a request with its total
          setStored((n) => (target.kind === 'building' ? n + res.photoCount : res.photoCount));
          const keys = new Set(batch.map((s) => s.key));
          setShots((list) => list.map((s) => (keys.has(s.key) ? { ...s, sent: true } : s)));
          onUploaded?.(res.items.map((i) => i.id));
        },
      },
    );
  }

  const errorCode = upload.error instanceof ApiError ? upload.error.code : undefined;
  const serverError = upload.error
    ? tPhotos(`errors.${isServerError(errorCode) ? errorCode : 'generic'}`, { max: MAX_PHOTOS })
    : null;

  const live = active && sensors.status === 'on' ? liveHint(active, sensors.reading) : null;
  function liveHint(spot: CaptureSpot, r: DeviceReading): string[] {
    const out: string[] = [];
    if (r.position && (r.accuracyM ?? Infinity) <= 30) {
      const d = metresBetween(frame, r.position as [number, number], spot.lonLat as [number, number]);
      out.push(d <= HERE_M ? t('hint.here') : t('hint.distance', { distance: Math.round(d) }));
    }
    if (r.headingDeg !== undefined) {
      const off = headingOff(spot, r.headingDeg);
      if (Math.abs(off) <= AIMED_DEG) out.push(t('hint.aimed'));
      else
        out.push(
          off > 0
            ? t('hint.turnRight', { deg: Math.round(off) })
            : t('hint.turnLeft', { deg: Math.round(-off) }),
        );
    }
    return out;
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-5 rounded-panel border border-line bg-surface p-5 sm:p-6"
      data-testid="photo-guide"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => void onFile(e)}
        data-testid="guide-input"
        tabIndex={-1}
        aria-hidden="true"
      />
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={titleId} className="font-display text-3xl italic leading-none">
          {t('title')}
        </h2>
        <Badge tone="neutral">{t('optional')}</Badge>
      </div>
      <p className="max-w-2xl text-ink-muted">{t('lead')}</p>

      <SensorBar status={sensors.status} onEnable={() => void sensors.enable()} />

      <CapturePlan
        walls={walls}
        spots={spots}
        frame={frame}
        activeId={activeId}
        doneIds={doneIds}
        reading={sensors.reading}
        onSelect={setActiveId}
      />
      <p className="text-sm text-ink-muted" role="status">
        {t('progress', { done: doneIds.size, total: spots.length })}
      </p>
      {spots.length > 0 && <GuideSteps spots={spots} spotTitle={spotTitle} />}

      {active && (
        <div
          className="flex flex-col gap-3 rounded-panel border border-accent/40 bg-paper p-4"
          data-testid="active-spot"
        >
          <h3 className="text-lg font-semibold">{spotTitle(active)}</h3>
          <p className="text-sm text-ink-muted">
            {t(`howTo.${active.kind}`, { distance: Math.round(active.distanceM) })}
          </p>
          {live && live.length > 0 && (
            <p
              className="text-sm font-semibold text-accent-strong"
              aria-live="polite"
              data-testid="live-hint"
            >
              {live.join(' ')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => openCamera(active)}
              disabled={upload.isPending || (!shotFor(active.id) && room === 0)}
            >
              {shotFor(active.id) ? t('retake') : t('take')}
            </Button>
          </div>
        </div>
      )}

      {shots.length > 0 && (
        <ul className="flex flex-col gap-3" data-testid="shots">
          {shots.map((s) => (
            <ShotRow
              key={s.key}
              shot={s}
              title={s.spot ? spotTitle(s.spot) : t('extraName', { n: s.key.slice(1) })}
              walls={walls}
              wallsLabel={wallsLabel}
              picking={picking === s.key}
              onPick={() => setPicking(picking === s.key ? null : s.key)}
              onChoose={(ids) => chooseSide(s.key, ids)}
              onRetake={() => openCamera(s.spot)}
              onRemove={() => remove(s.key)}
            />
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <h3 className="font-semibold">{t('extraTitle')}</h3>
        <p className="text-sm text-ink-muted">{t('extraLead')}</p>
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openCamera(undefined)}
            disabled={room === 0 || upload.isPending}
          >
            {t('addExtra')}
          </Button>
        </div>
      </div>

      {stored > photoCount || stored >= MAX_PHOTOS ? (
        <p role="status" className="border-l-2 border-success bg-success/5 px-4 py-3">
          {t('stored', { count: stored })}{' '}
          {stored >= MAX_PHOTOS ? t('limitReached', { max: MAX_PHOTOS }) : null}
        </p>
      ) : null}

      {pickError && (
        <p role="alert" className="text-sm text-danger">
          {pickError}
        </p>
      )}

      {unsent.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted">{t('privacyNote')}</p>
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
              {upload.isPending ? t('sending') : t('send', { count: unsent.length })}
            </Button>
            {serverError && (
              <p role="alert" className="text-sm text-danger">
                {serverError}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function SensorBar({ status, onEnable }: { status: SensorStatus; onEnable: () => void }) {
  const t = useTranslations('customer.photoGuide.sensors');
  if (status === 'off')
    return (
      <div className="flex flex-col items-start gap-2">
        <Button variant="secondary" size="sm" onClick={onEnable}>
          {t('enable')}
        </Button>
        <p className="text-sm text-ink-muted">{t('why')}</p>
      </div>
    );
  return (
    <p
      className={`text-sm ${status === 'on' ? 'text-success' : 'text-ink-muted'}`}
      role="status"
      data-testid="sensor-status"
    >
      {t(status)}
    </p>
  );
}

function ShotRow({
  shot,
  title,
  walls,
  wallsLabel,
  picking,
  onPick,
  onChoose,
  onRetake,
  onRemove,
}: {
  shot: Shot;
  title: string;
  walls: Wall[];
  wallsLabel: (ids: string[]) => string;
  picking: boolean;
  onPick: () => void;
  onChoose: (ids: string[]) => void;
  onRetake: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('customer.photoGuide');
  const warnings = shot.quality?.warnings ?? [];
  const mismatch = shot.side === null && shot.spot && shot.guess;
  return (
    <li className="flex gap-3 rounded-panel border border-line p-3" data-testid={`shot-${shot.key}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URL, no optimisation */}
      <img src={shot.url} alt="" className="h-20 w-20 shrink-0 rounded-panel object-cover" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{title}</span>
          <Badge tone={shot.sent ? 'success' : 'neutral'}>{shot.sent ? t('sent') : t('done')}</Badge>
        </div>
        {shot.side && shot.side.wallIds.length > 0 && (
          <p className="text-sm text-ink-muted">
            {t(`side.${shot.side.source}`, { walls: wallsLabel(shot.side.wallIds) })}
          </p>
        )}
        {mismatch && (
          <div className="flex flex-col gap-2" role="group" aria-label={t('side.pickTitle')}>
            <p className="text-sm font-semibold text-danger">
              {t('side.mismatch', { walls: wallsLabel(shot.guess!.wallIds) })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => onChoose(shot.spot!.wallIds)}>
                {t('side.keep', { walls: wallsLabel(shot.spot!.wallIds) })}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onChoose(shot.guess!.wallIds)}>
                {t('side.useGuess', { walls: wallsLabel(shot.guess!.wallIds) })}
              </Button>
              <Button size="sm" variant="secondary" onClick={onPick} aria-expanded={picking}>
                {t('side.other')}
              </Button>
            </div>
          </div>
        )}
        {(picking || (shot.side === null && !mismatch)) && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('side.pickTitle')}>
            {walls.map((w) => (
              <Button key={w.id} size="sm" variant="secondary" onClick={() => onChoose([w.id])}>
                {wallsLabel([w.id])}
              </Button>
            ))}
          </div>
        )}
        {warnings.length > 0 && !shot.sent && (
          <p className="text-sm text-danger" data-testid={`quality-${shot.key}`}>
            {warnings.map((w) => t(`quality.${w}` as 'quality.blurry')).join(' ')} {t('quality.retakeHint')}
          </p>
        )}
        {!shot.sent && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={onRetake}>
              {t('retake')}
            </Button>
            <Button size="sm" variant="ghost" onClick={onRemove}>
              {t('remove')}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
