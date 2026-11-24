'use client';

// CC-12 / A3: the facade reading of a request for staff — what the AI read from the customer's photos
// and the oblique house crops (colours, windows and doors per wall, measured or estimated, from which
// kind of photo), and a button to read it (again).
import type { FacadeWall } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api';
import { useReadFacade, useRequestFacade } from '../api/request-detail';
import { compassOf } from '../photo-sides';

const ERROR_CODES = ['NO_PHOTOS', 'AI_DISABLED', 'NOT_MEASURED', 'NO_WALLS'] as const;
type ErrorCode = (typeof ERROR_CODES)[number];
const isErrorCode = (c: string): c is ErrorCode => (ERROR_CODES as readonly string[]).includes(c);

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span
        aria-hidden
        className="inline-block h-4 w-4 rounded-sm border border-line"
        style={{ background: color }}
      />
      {label}
    </span>
  );
}

function WallRow({ wall }: { wall: FacadeWall }) {
  const t = useTranslations('admin.oblique.facade');
  const ts = useTranslations('admin.ai.photos.side');
  const windows = wall.openings.filter((o) => o.kind === 'window').length;
  const doors = wall.openings.filter((o) => o.kind === 'door').length;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-wall-id={wall.id}>
      <span className="font-mono">{wall.id}</span>
      <span className="text-ink-muted">{ts(compassOf(wall.facingDeg))}</span>
      <span>{t('openings', { windows, doors })}</span>
      <Badge tone={wall.accuracy === 'measured' ? 'success' : 'neutral'}>
        {t(wall.accuracy === 'measured' ? 'measured' : 'approximate')}
      </Badge>
      {(wall.sources ?? []).map((s) => (
        <Badge key={s} tone="info">
          {t(`source.${s}`)}
        </Badge>
      ))}
    </li>
  );
}

export function FacadePanel({ requestId }: { requestId: string }) {
  const t = useTranslations('admin.oblique.facade');
  const toast = useToast();
  const facade = useRequestFacade(requestId);
  const read = useReadFacade(requestId);

  const start = () =>
    read.mutate(undefined, {
      onSuccess: () => toast(t('readDone'), 'success'),
      onError: (e) => {
        const code = e instanceof ApiError ? (e.problem?.code ?? '') : '';
        toast(isErrorCode(code) ? t(`error.${code}`) : t('error.other'), 'error');
      },
    });
  const button = (
    <Button
      variant="secondary"
      size="sm"
      className="shrink-0 whitespace-nowrap"
      onClick={start}
      loading={read.isPending}
    >
      {facade.data ? t('readAgain') : t('read')}
    </Button>
  );
  const data = facade.data;

  return (
    <Card title={t('title')} actions={button} data-testid="facade-panel">
      {facade.isPending ? (
        <Spinner />
      ) : !data ? (
        <p className="text-sm text-ink-muted">{t('none')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p>{data.summary}</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
            <span>{t('confidence', { pct: Math.round(data.confidence * 100) })}</span>
            <span>{t('photos', { count: data.photoCount })}</span>
            <Swatch color={data.wallColor} label={t('wallColor')} />
            <Swatch color={data.roofColor} label={t('roofColor')} />
          </div>
          {data.walls.length > 0 && (
            <ul className="flex flex-col gap-2" data-testid="facade-walls">
              {data.walls.map((w) => (
                <WallRow key={w.id} wall={w} />
              ))}
            </ul>
          )}
          <p className="text-xs text-ink-muted">{data.note}</p>
        </div>
      )}
      <p className="mt-3 text-xs text-ink-muted">{t('hint')}</p>
    </Card>
  );
}
