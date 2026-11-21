'use client';

// Correction mode (FE-10.1, ADR 0003 D): tools that describe correction operations (fill a notch, overhang,
// move a vertex, remove a facet), a local operation list with undo/redo, and the server's dry-run preview
// (areas, panels) after every change. The client never computes areas: plan geometry is for drawing only.
// Saving, the before/after comparison table and history are FE-10.2 (see the disabled save button).
import type { CorrectionOp, RoofMeasurement, RoofRequestDetail } from '@roofit/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useId, useMemo, useState, type Dispatch, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatArea, formatCount, formatKwp, formatLength } from '@/lib/format';
import { useCorrectionPreview } from '../api/correction';
import {
  changedFacetIds,
  MAX_OPS,
  opErrorTargets,
  OVERHANG_MAX_M,
  parseDecimal,
  type OpAction,
  type OpErrorTargets,
  type OpHistory,
} from '../correction-ops';
import { hasVertexHeights, measurementFrame, outerRing, type XY } from '../plan-geometry';
import { PlanEditor } from './PlanEditor';

const Roof3D = dynamic(() => import('./Roof3D'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[380px] items-center justify-center">
      <Spinner />
    </div>
  ),
});

const LAYERS_3D = { walls: true, panels: true, edges: true };
const NO_ERRORS: OpErrorTargets = { opIndexes: new Set(), facetIds: new Set(), messages: [] };

type Measured = RoofRequestDetail & { measurement: RoofMeasurement };

function ToolSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-4">
      <h4 id={id} className="font-mono text-xs tracking-label text-ink-muted">
        {title}
      </h4>
      {children}
    </section>
  );
}

function BeforeAfter({
  label,
  before,
  after,
  testId,
}: {
  label: string;
  before: string;
  after: string;
  testId?: string;
}) {
  const t = useTranslations('admin.correction.preview');
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="tabular flex flex-wrap items-baseline gap-x-2 text-lg" data-testid={testId}>
        <span className="text-ink-muted">
          <span className="sr-only">{t('before')} </span>
          {before}
        </span>
        <span aria-hidden="true">→</span>
        <span className="font-medium">
          <span className="sr-only">{t('after')} </span>
          {after}
        </span>
      </dd>
    </div>
  );
}

/** Keyboard focus is in a text field: leave Ctrl+Z / Ctrl+Y to the field. */
const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function CorrectionMode({
  r,
  history,
  dispatch,
  onClose,
  initialFacetId = null,
}: {
  r: Measured;
  history: OpHistory;
  dispatch: Dispatch<OpAction>;
  onClose: () => void;
  initialFacetId?: string | null;
}) {
  const t = useTranslations('admin.correction');
  const tc = useTranslations('common');
  const t3 = useTranslations('admin.view3d');
  const qc = useQueryClient();
  const base = r.measurement;
  const ops = history.present;
  const frame = useMemo(() => measurementFrame(base), [base]);
  const preview = useCorrectionPreview(r.id, base.id, ops);
  const shown = preview.data?.measurement ?? base;
  const shownLayout = preview.data ? preview.data.layout : r.layout;

  const [facetId, setFacetId] = useState<string | null>(initialFacetId);
  const [vertex, setVertex] = useState<number | null>(null);
  const facet = shown.facets.find((f) => f.id === facetId) ?? null;
  const vertexCount = facet ? outerRing(facet.polygon).length - 1 : 0;
  const vertexIndex = vertex !== null && vertex < vertexCount ? vertex : null;

  const [eave, setEave] = useState('');
  const [rake, setRake] = useState('');
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [overhangError, setOverhangError] = useState<{ eave?: boolean; rake?: boolean }>({});
  const [dx, setDx] = useState('0');
  const [dy, setDy] = useState('0');
  const [moveError, setMoveError] = useState<{ dx?: boolean; dy?: boolean }>({});

  const error =
    preview.error instanceof ApiError ? preview.error : preview.error ? new ApiError(0, null) : null;
  // 422 paths (ops[i]…) are only mapped when the answer belongs to exactly the current list.
  const targets =
    error?.status === 422 && preview.settled ? opErrorTargets(error.fieldErrors, ops) : NO_ERRORS;
  const changed = useMemo(
    () => (preview.data ? changedFacetIds(base, preview.data.measurement) : []),
    [base, preview.data],
  );
  const changedSet = useMemo(() => new Set(changed), [changed]);

  const selectFacet = (id: string) => {
    setFacetId((cur) => (cur === id ? null : id));
    setVertex(null);
  };
  const add = (op: CorrectionOp) => dispatch({ type: 'add', op });
  const full = ops.length >= MAX_OPS;

  // Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) while correction mode is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) dispatch({ type: 'undo' });
      else if (k === 'y' || (k === 'z' && e.shiftKey)) dispatch({ type: 'redo' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch]);

  const submitOverhang = (e: FormEvent) => {
    e.preventDefault();
    const eaveM = parseDecimal(eave);
    const rakeM = parseDecimal(rake);
    const bad = (n: number | null) => n === null || n < 0 || n > OVERHANG_MAX_M;
    if (bad(eaveM) || bad(rakeM)) {
      setOverhangError({ eave: bad(eaveM), rake: bad(rakeM) });
      return;
    }
    setOverhangError({});
    add({
      type: 'overhang',
      eaveM: eaveM!,
      rakeM: rakeM!,
      facetIds: scope === 'selected' && facet ? [facet.id] : null,
    });
  };

  const moveTo = (id: string, index: number, to: XY) =>
    add({ type: 'moveVertex', facetId: id, vertexIndex: index, to: frame.unproject(to) });

  const submitMove = (e: FormEvent) => {
    e.preventDefault();
    if (!facet || vertexIndex === null) return;
    const x = parseDecimal(dx);
    const y = parseDecimal(dy);
    if (x === null || y === null) {
      setMoveError({ dx: x === null, dy: y === null });
      return;
    }
    setMoveError({});
    if (x === 0 && y === 0) return;
    const [px, py] = frame.project(outerRing(facet.polygon)[vertexIndex]!);
    moveTo(facet.id, vertexIndex, [px + x, py + y]);
    setDx('0');
    setDy('0');
  };

  const describe = (op: CorrectionOp) => {
    switch (op.type) {
      case 'fillNotches':
      case 'removeFacet':
      case 'replaceFacet':
        return t(`ops.${op.type}`, { facet: op.facetId });
      case 'moveVertex':
        return t('ops.moveVertex', { facet: op.facetId, n: op.vertexIndex + 1 });
      case 'overhang':
        return t('ops.overhang', {
          eave: formatLength(op.eaveM),
          rake: formatLength(op.rakeM),
          facets: op.facetIds?.length ? op.facetIds.join(', ') : t('ops.all'),
        });
    }
  };

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ['admin', 'roof-request', r.id] });
    void qc.resetQueries({ queryKey: ['admin', 'correction-preview', r.id] });
  };

  const facetOptions = [
    { value: '', label: t('facetNone') },
    ...shown.facets.map((f) => ({ value: f.id, label: `${f.id} · ${tc(`orientation.${f.orientation}`)}` })),
  ];
  const vertexOptions = [
    { value: '', label: t('move.vertexNone') },
    ...Array.from({ length: vertexCount }, (_, i) => ({
      value: String(i),
      label: t('move.vertexOption', { n: i + 1 }),
    })),
  ];

  // Per-facet rows: every facet before and after (removed facets and new ones included).
  const afterById = new Map(shown.facets.map((f) => [f.id, f]));
  const beforeById = new Map(base.facets.map((f) => [f.id, f]));
  const rowIds = [
    ...base.facets.map((f) => f.id),
    ...shown.facets.filter((f) => !beforeById.has(f.id)).map((f) => f.id),
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="correction-mode">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-ink/70 pb-4">
        <div className="flex max-w-2xl flex-col gap-2">
          <h2 className="font-display text-4xl italic leading-none">{t('title')}</h2>
          <p className="text-sm text-ink-muted">{t('intro')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* TODO(FE-10.2): enable and POST without dryRun: postCorrection(r.id, { baseMeasurementId:
              base.id, ops, note }) from ../api/correction, after the before/after comparison table. */}
          <Button size="sm" disabled aria-describedby="correction-save-later" data-testid="correction-save">
            {t('save')}
          </Button>
          <span id="correction-save-later" className="text-xs text-ink-muted">
            {t('saveLater')}
          </span>
          <Button size="sm" variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)_23rem]">
        {/* Tools */}
        <Card title={t('tools')} className="self-start" data-testid="correction-tools">
          <div className="flex flex-col gap-4">
            <Select
              label={t('facet')}
              hint={t('facetHint')}
              options={facetOptions}
              value={facet?.id ?? ''}
              onChange={(e) => {
                setFacetId(e.target.value || null);
                setVertex(null);
              }}
            />

            <ToolSection title={t('fill.title')}>
              <p className="text-sm text-ink-muted">{t('fill.hint')}</p>
              <Button
                size="sm"
                variant="secondary"
                disabled={!facet || full}
                onClick={() => facet && add({ type: 'fillNotches', facetId: facet.id })}
              >
                {t('fill.action')}
              </Button>
            </ToolSection>

            <ToolSection title={t('overhang.title')}>
              <form className="flex flex-col gap-3" onSubmit={submitOverhang} noValidate>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label={t('overhang.eave')}
                    unit="m"
                    inputMode="decimal"
                    placeholder="0,5"
                    value={eave}
                    onChange={(e) => setEave(e.target.value)}
                    error={overhangError.eave ? t('overhang.invalid') : undefined}
                  />
                  <Input
                    label={t('overhang.rake')}
                    unit="m"
                    inputMode="decimal"
                    placeholder="0,3"
                    value={rake}
                    onChange={(e) => setRake(e.target.value)}
                    error={overhangError.rake ? t('overhang.invalid') : undefined}
                  />
                </div>
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1 font-mono text-xs tracking-label text-ink-muted">
                    {t('overhang.scope')}
                  </legend>
                  {(['all', 'selected'] as const).map((s) => (
                    <label key={s} className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="overhang-scope"
                        value={s}
                        checked={scope === s}
                        disabled={s === 'selected' && !facet}
                        onChange={() => setScope(s)}
                        className="h-4 w-4 accent-[rgb(var(--accent))] focus-visible:outline-accent"
                      />
                      {s === 'all'
                        ? t('overhang.scopeAll')
                        : `${t('overhang.scopeSelected')}${facet ? ` (${facet.id})` : ''}`}
                    </label>
                  ))}
                </fieldset>
                <p className="text-sm text-ink-muted">{t('overhang.hint')}</p>
                <Button type="submit" size="sm" variant="secondary" disabled={full}>
                  {t('overhang.action')}
                </Button>
              </form>
            </ToolSection>

            <ToolSection title={t('move.title')}>
              <form className="flex flex-col gap-3" onSubmit={submitMove} noValidate>
                <Select
                  label={t('move.vertex')}
                  options={vertexOptions}
                  value={vertexIndex === null ? '' : String(vertexIndex)}
                  disabled={!facet}
                  onChange={(e) => setVertex(e.target.value === '' ? null : Number(e.target.value))}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label={t('move.dx')}
                    unit="m"
                    inputMode="decimal"
                    value={dx}
                    disabled={vertexIndex === null}
                    onChange={(e) => setDx(e.target.value)}
                    error={moveError.dx ? t('move.invalid') : undefined}
                  />
                  <Input
                    label={t('move.dy')}
                    unit="m"
                    inputMode="decimal"
                    value={dy}
                    disabled={vertexIndex === null}
                    onChange={(e) => setDy(e.target.value)}
                    error={moveError.dy ? t('move.invalid') : undefined}
                  />
                </div>
                <p className="text-sm text-ink-muted">{t('move.hint')}</p>
                <Button type="submit" size="sm" variant="secondary" disabled={vertexIndex === null || full}>
                  {t('move.action')}
                </Button>
              </form>
            </ToolSection>

            <ToolSection title={t('remove.title')}>
              <Button
                size="sm"
                variant="secondary"
                disabled={!facet || full}
                onClick={() => {
                  if (!facet) return;
                  add({ type: 'removeFacet', facetId: facet.id });
                  setFacetId(null);
                }}
              >
                {t('remove.action')}
              </Button>
            </ToolSection>
          </div>
        </Card>

        {/* Plan editor + 3D preview */}
        <div className="flex min-w-0 flex-col gap-4">
          <PlanEditor
            measurement={shown}
            base={preview.data ? base : null}
            frame={frame}
            selectedFacetId={facet?.id ?? null}
            onSelectFacet={selectFacet}
            selectedVertex={vertexIndex}
            onSelectVertex={setVertex}
            onMoveVertex={moveTo}
            changedFacetIds={changedSet}
            errorFacetIds={targets.facetIds}
            className="h-[56vh] min-h-[340px] rounded-panel border border-ink/80 bg-surface p-4"
          />
          <p className="text-sm text-ink-muted">
            {t('plan.legend')} {preview.data && t('preview.legend')}
          </p>
          <section aria-label={t('preview.view3d')} className="flex flex-col gap-2">
            <h3 className="font-mono text-xs tracking-label text-ink-muted">{t('preview.view3d')}</h3>
            {hasVertexHeights(shown) ? (
              <Roof3D
                measurement={shown}
                layout={shownLayout}
                selectedFacetId={facet?.id ?? null}
                onSelectFacet={selectFacet}
                layers={LAYERS_3D}
                ghost={preview.data ? base : null}
                highlightFacetIds={changed}
                className="h-[380px] overflow-hidden rounded-panel border border-ink/80 bg-surface"
              />
            ) : (
              <EmptyState title={t3('noHeights')} />
            )}
          </section>
        </div>

        {/* Operations + preview */}
        <div className="flex min-w-0 flex-col gap-6 self-start">
          <Card
            title={t('ops.title')}
            data-testid="correction-ops"
            actions={
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => dispatch({ type: 'undo' })}
                  disabled={history.past.length === 0}
                  aria-keyshortcuts="Control+Z"
                >
                  {t('ops.undo')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => dispatch({ type: 'redo' })}
                  disabled={history.future.length === 0}
                  aria-keyshortcuts="Control+Y"
                >
                  {t('ops.redo')}
                </Button>
              </div>
            }
          >
            {ops.length === 0 ? (
              <p className="text-sm text-ink-muted">{t('ops.empty')}</p>
            ) : (
              <>
                <ol className="flex flex-col divide-y divide-line" data-testid="correction-op-list">
                  {ops.map((op, i) => {
                    const invalid = targets.opIndexes.has(i);
                    return (
                      <li
                        key={`${i}-${op.type}`}
                        className={cn(
                          'flex items-start gap-3 py-2',
                          invalid && 'border-l-2 border-danger pl-2',
                        )}
                        data-invalid={invalid || undefined}
                      >
                        <span className="font-mono text-xs leading-6 text-ink-muted">{i + 1}</span>
                        <span className="flex-1 text-sm leading-6">
                          {describe(op)}
                          {invalid && (
                            <span className="ml-2 font-mono text-xs tracking-label text-danger">
                              {t('ops.invalid')}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => dispatch({ type: 'remove', index: i })}
                          aria-label={t('ops.removeOne', { n: i + 1 })}
                          className="rounded px-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink focus-visible:outline-accent"
                        >
                          ✕
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <Button
                  variant="link"
                  size="sm"
                  className="mt-2 text-sm"
                  onClick={() => dispatch({ type: 'clear' })}
                >
                  {t('ops.clear')}
                </Button>
              </>
            )}
            {full && <p className="mt-2 text-sm text-warning">{t('ops.limit', { max: MAX_OPS })}</p>}
            <p className="mt-3 text-xs text-ink-muted">{t('ops.shortcuts')}</p>
          </Card>

          <Card
            title={t('preview.title')}
            data-testid="correction-preview"
            actions={
              <span className="font-mono text-[10px] tracking-label text-ink-muted">
                {t('preview.source')}
              </span>
            }
          >
            <div className="flex flex-col gap-4">
              <div aria-live="polite" className="min-h-5 text-sm text-ink-muted">
                {preview.loading && (
                  <span className="flex items-center gap-2">
                    <Spinner /> {t('preview.loading')}
                  </span>
                )}
              </div>

              {error &&
                (error.status === 409 ? (
                  <ErrorState
                    title={t('errors.conflict')}
                    description={t('errors.conflictText')}
                    action={
                      <Button size="sm" variant="secondary" onClick={reload}>
                        {t('errors.reload')}
                      </Button>
                    }
                  />
                ) : error.status === 422 ? (
                  <ErrorState
                    title={error.problem?.title ?? t('errors.geometry')}
                    description={
                      <span className="flex flex-col gap-1">
                        {(targets.messages.length
                          ? targets.messages
                          : Object.entries(error.fieldErrors).map(([field, message]) => ({
                              field,
                              message,
                              opIndex: null,
                            }))
                        ).map((m) => (
                          <span key={m.field}>
                            {m.opIndex === null
                              ? m.message
                              : t('errors.opLine', { n: m.opIndex + 1, message: m.message })}
                          </span>
                        ))}
                      </span>
                    }
                  />
                ) : (
                  <ErrorState
                    title={t('errors.generic')}
                    action={
                      <Button size="sm" variant="secondary" onClick={() => void preview.refetch()}>
                        {t('errors.retry')}
                      </Button>
                    }
                  />
                ))}

              {ops.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('preview.empty')}</p>
              ) : (
                preview.data && (
                  <>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                      <BeforeAfter
                        label={t('preview.areaSloped')}
                        before={formatArea(base.totals.areaSlopedM2)}
                        after={formatArea(preview.data.measurement.totals.areaSlopedM2)}
                        testId="preview-total"
                      />
                      <BeforeAfter
                        label={t('preview.areaPlan')}
                        before={formatArea(base.totals.areaPlanM2)}
                        after={formatArea(preview.data.measurement.totals.areaPlanM2)}
                      />
                      <BeforeAfter
                        label={t('preview.panels')}
                        before={formatCount(r.layout?.totals.panelCount)}
                        after={formatCount(preview.data.layout?.totals.panelCount)}
                        testId="preview-panels"
                      />
                      <BeforeAfter
                        label={t('preview.power')}
                        before={formatKwp(r.layout?.totals.kwp)}
                        after={formatKwp(preview.data.layout?.totals.kwp)}
                      />
                    </dl>
                  </>
                )
              )}

              <div className="flex flex-col gap-2">
                <h4 className="font-mono text-xs tracking-label text-ink-muted">{t('preview.facets')}</h4>
                <Table data-testid="preview-facets">
                  <THead>
                    <TR>
                      <TH>{t('facet')}</TH>
                      <TH numeric>{t('preview.before')}</TH>
                      <TH numeric>{t('preview.after')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {rowIds.map((id) => {
                      const b = beforeById.get(id);
                      const a = afterById.get(id);
                      const f = a ?? b!;
                      return (
                        <TR
                          key={id}
                          selected={id === facet?.id}
                          onClick={() => a && selectFacet(id)}
                          className={cn(
                            a && 'cursor-pointer hover:bg-ink/5',
                            targets.facetIds.has(id) && 'bg-danger/5',
                          )}
                        >
                          <TD>
                            <span className="font-mono">{id}</span>{' '}
                            <span className="text-sm text-ink-muted">
                              {tc(`orientation.${f.orientation}`)}
                            </span>
                          </TD>
                          <TD numeric>{b ? formatArea(b.areaSlopedM2) : t('preview.added')}</TD>
                          <TD numeric className={cn(changedSet.has(id) && 'font-medium')}>
                            {a ? formatArea(a.areaSlopedM2) : t('preview.removed')}
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
