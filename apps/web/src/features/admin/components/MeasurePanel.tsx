'use client';

// Side panel for the 3D point-to-point measuring tool: on/off, roof or facade, list of measurements
// (total length, its horizontal and vertical parts), remove one, clear all. The points themselves are
// picked in Roof3D. On a facade the points snap to wall corners and to window and door corners, so the
// horizontal part of a window's diagonal is its width and the vertical part its height.
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatLength } from '@/lib/format';
import { measureParts } from '@/components/roof/plan-geometry';
import type { Measure3D } from '@/components/roof/Roof3D';

export type MeasureSurface = 'roof' | 'facade';

export function MeasurePanel({
  active,
  onToggle,
  surface = 'roof',
  onSurface,
  measures,
  onRemove,
  onClear,
}: {
  active: boolean;
  onToggle: () => void;
  surface?: MeasureSurface;
  onSurface?: (surface: MeasureSurface) => void;
  measures: readonly Measure3D[];
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations('admin.view3d');
  return (
    <Card title={t('measureTitle')} className="self-start" data-testid="measure-panel">
      <div className="flex flex-col gap-4">
        <Button
          variant={active ? 'primary' : 'secondary'}
          size="sm"
          aria-pressed={active}
          onClick={onToggle}
          className="w-full"
        >
          {active ? t('measureStop') : t('measure')}
        </Button>
        {active && onSurface && (
          <div role="radiogroup" aria-label={t('measureSurface')} className="grid grid-cols-2 gap-2">
            {(['roof', 'facade'] as const).map((s) => (
              <Button
                key={s}
                role="radio"
                aria-checked={surface === s}
                variant={surface === s ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onSurface(s)}
              >
                {t(s === 'roof' ? 'surfaceRoof' : 'surfaceFacade')}
              </Button>
            ))}
          </div>
        )}
        {active && (
          <p className="text-sm text-ink-muted">
            {t(surface === 'facade' ? 'measureHintFacade' : 'measureHint')}
          </p>
        )}

        {measures.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('noMeasures')}</p>
        ) : (
          <>
            <ol className="flex flex-col divide-y divide-line" data-testid="measure-list">
              {measures.map((ms, i) => {
                const d = measureParts(ms.a, ms.b);
                return (
                  <li key={ms.id} className="flex items-start gap-3 py-2">
                    <span className="font-mono text-xs text-ink-muted">{i + 1}</span>
                    <span className="flex flex-1 flex-col">
                      <span className="tabular text-lg leading-tight">{formatLength(d.total)}</span>
                      <span className="tabular text-xs text-ink-muted">
                        {t('horizontal', { length: formatLength(d.horizontal) })} ·{' '}
                        {t('vertical', { length: formatLength(d.vertical) })}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(ms.id)}
                      aria-label={t('remove', { n: i + 1 })}
                      className="rounded px-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink"
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ol>
            <Button variant="link" size="sm" className="self-start text-sm" onClick={onClear}>
              {t('clear')}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}
