import type { MeasurementCorrection } from '@roofit/contracts';
import pilliroo from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { metresPerDegree } from '../plan-geometry';
import { RequestDetail } from './RequestDetail';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

const pillirooId = Object.entries(tokens as Record<string, string>).find(
  ([, t]) => t === 'fixture-token-measured-pilliroo-11',
)![0];

const WAIT = { timeout: 4000 };

/** Bodies of every POST …/measurement/corrections, in order. */
let sent: MeasurementCorrection[] = [];

beforeEach(async () => {
  await api.POST('/v1/auth/login', { body: { email: 'admin@roofit.test', password: 'password123' } });
  sent = [];
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && request.url.endsWith('/measurement/corrections'))
      void request
        .clone()
        .json()
        .then((b) => sent.push(b as MeasurementCorrection));
  });
});

afterEach(() => server.events.removeAllListeners());

async function openCorrection() {
  const user = userEvent.setup();
  renderWithProviders(<RequestDetail requestId={pillirooId} />);
  await user.click(await screen.findByRole('tab', { name: 'Mõõdud' }));
  await user.click(screen.getByRole('button', { name: 'Paranda katust' }));
  const mode = screen.getByTestId('correction-mode');
  const tools = within(screen.getByTestId('correction-tools'));
  const ops = () => within(screen.getByTestId('correction-ops'));
  const facetRow = (id: string) =>
    within(screen.getByTestId('preview-facets')).getByRole('row', { name: new RegExp(`^${id}\\b`) });
  return { user, mode, tools, ops, facetRow };
}

describe('CorrectionMode (FE-10.1)', () => {
  it('Pilliroo: fill the NW facet notch → server preview 245,2 m² total, NW 107,8 m²', async () => {
    const { user, tools, facetRow } = await openCorrection();
    expect(screen.getByText('Lisa operatsioon, et näha serveri arvutatud eelvaadet.')).toBeVisible();
    expect(facetRow('F1')).toHaveTextContent('100,9 m²');

    await user.selectOptions(tools.getByLabelText('Tahk'), 'F1');
    await user.click(tools.getByRole('button', { name: 'Täida sisselõige' }));

    expect(within(screen.getByTestId('correction-op-list')).getByRole('listitem')).toHaveTextContent(
      'Täida sisselõige · F1',
    );
    await waitFor(() => expect(screen.getByTestId('preview-total')).toHaveTextContent('245,2 m²'), WAIT);
    expect(screen.getByTestId('preview-total')).toHaveTextContent('238,3 m²'); // before
    expect(facetRow('F1')).toHaveTextContent('107,8 m²');
    expect(facetRow('F2')).toHaveTextContent('87,7 m²');
    expect(screen.getByTestId('preview-panels').textContent).toMatch(/\d+.*→.*\d+/);
    // dry run on the current measurement; the exact op shape the mock (and BE-5.9) knows
    expect(sent.at(-1)).toEqual({
      baseMeasurementId: pilliroo.id,
      ops: [{ type: 'fillNotches', facetId: 'F1' }],
      dryRun: true,
    });
    // the corrected facet is marked on the plan, the original shape stays as an outline
    const plan = screen.getByTestId('plan-editor');
    expect(plan.querySelector('[data-facet-id="F1"]')).toHaveAttribute('data-changed', 'true');
    expect(plan.querySelectorAll('[data-testid="plan-ghost"]').length).toBeGreaterThan(0);
    // saving is FE-10.2
    expect(screen.getByTestId('correction-save')).toBeDisabled();
  });

  it('overhang inputs produce an overhang op and a server preview', async () => {
    const { user, tools, ops } = await openCorrection();
    await user.type(tools.getByLabelText('Räästas'), '0,5');
    await user.type(tools.getByLabelText('Otsaserv'), '0,3');
    await user.click(tools.getByRole('button', { name: 'Lisa räästad' }));

    expect(ops().getByRole('listitem')).toHaveTextContent('Räästas 0,5 m · otsaserv 0,3 m · kõik tahud');
    await waitFor(() => expect(screen.getByTestId('preview-total')).toBeInTheDocument(), WAIT);
    expect(sent.at(-1)?.ops).toEqual([{ type: 'overhang', eaveM: 0.5, rakeM: 0.3, facetIds: null }]);
    const after = screen.getByTestId('preview-total').textContent!.split('→')[1]!;
    expect(after).toMatch(/m²/);
    expect(after).not.toContain('238,3');
  });

  it('overhang applies to the selected facet only and checks the 0–2 m limit', async () => {
    const { user, tools, ops } = await openCorrection();
    await user.type(tools.getByLabelText('Räästas'), '3');
    await user.type(tools.getByLabelText('Otsaserv'), '0');
    await user.click(tools.getByRole('button', { name: 'Lisa räästad' }));
    expect(tools.getAllByText('Sisesta arv vahemikus 0–2, nt 0,5.')).toHaveLength(1);
    expect(ops().getByText('Operatsioone pole. Vali tahk ja tööriist.')).toBeVisible();

    await user.selectOptions(tools.getByLabelText('Tahk'), 'F2');
    await user.clear(tools.getByLabelText('Räästas'));
    await user.type(tools.getByLabelText('Räästas'), '0,4');
    await user.click(tools.getByLabelText('valitud tahule (F2)'));
    await user.click(tools.getByRole('button', { name: 'Lisa räästad' }));
    expect(ops().getByRole('listitem')).toHaveTextContent('Räästas 0,4 m · otsaserv 0,0 m · F2');
  });

  it('undo removes the op (button and Ctrl+Z), redo brings it back (Ctrl+Y)', async () => {
    const { user, tools, ops } = await openCorrection();
    await user.selectOptions(tools.getByLabelText('Tahk'), 'F1');
    await user.click(tools.getByRole('button', { name: 'Täida sisselõige' }));
    expect(ops().getAllByRole('listitem')).toHaveLength(1);

    await user.click(ops().getByRole('button', { name: 'Võta tagasi' }));
    expect(ops().queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByText('Lisa operatsioon, et näha serveri arvutatud eelvaadet.')).toBeVisible();

    await user.click(ops().getByRole('button', { name: 'Tee uuesti' }));
    expect(ops().getAllByRole('listitem')).toHaveLength(1);

    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Control>}z{/Control}');
    expect(ops().queryAllByRole('listitem')).toHaveLength(0);
    await user.keyboard('{Control>}y{/Control}');
    expect(ops().getAllByRole('listitem')).toHaveLength(1);

    await user.click(ops().getByRole('button', { name: 'Eemalda operatsioon 1' }));
    expect(ops().queryAllByRole('listitem')).toHaveLength(0);
  });

  it('moves a vertex numerically (no dragging needed) → moveVertex with [lon, lat]', async () => {
    const { user, tools, ops } = await openCorrection();
    await user.selectOptions(tools.getByLabelText('Tahk'), 'F2');
    await user.selectOptions(tools.getByLabelText('Tipp'), '0');
    const dx = tools.getByLabelText('Nihe itta (Δx)');
    await user.clear(dx);
    await user.type(dx, '0,5');
    await user.click(tools.getByRole('button', { name: 'Liiguta tippu' }));

    expect(ops().getByRole('listitem')).toHaveTextContent('Liiguta tippu · F2 tipp 1');
    await waitFor(() => expect(sent.length).toBeGreaterThan(0), WAIT);
    const op = sent.at(-1)!.ops[0]!;
    expect(op).toMatchObject({ type: 'moveVertex', facetId: 'F2', vertexIndex: 0 });
    const from = pilliroo.facets.find((f) => f.id === 'F2')!.polygon.coordinates[0]![0]!;
    const to = (op as { to: number[] }).to;
    const k = metresPerDegree(from[1]!);
    expect((to[0]! - from[0]!) * k.lon).toBeCloseTo(0.5, 2);
    expect((to[1]! - from[1]!) * k.lat).toBeCloseTo(0, 2);
  });

  it('removes a facet', async () => {
    const { user, tools, ops, facetRow } = await openCorrection();
    await user.selectOptions(tools.getByLabelText('Tahk'), 'F4');
    await user.click(tools.getByRole('button', { name: 'Kustuta tahk' }));
    expect(ops().getByRole('listitem')).toHaveTextContent('Kustuta tahk · F4');
    await waitFor(() => expect(facetRow('F4')).toHaveTextContent('kustutatud'), WAIT);
  });

  it('422: shows the server message and highlights the operation and its facet', async () => {
    server.use(
      http.post('*/v1/admin/roof-requests/:id/measurement/corrections', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Geomeetria viga',
            status: 422,
            code: 'GEOMETRY_INVALID',
            errors: [{ field: 'ops[0].facetId', message: 'Tahku ei saa pärast parandust mõõta' }],
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const { user, tools, ops } = await openCorrection();
    await user.selectOptions(tools.getByLabelText('Tahk'), 'F3');
    await user.click(tools.getByRole('button', { name: 'Täida sisselõige' }));

    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert).toHaveTextContent('Geomeetria viga');
    expect(alert).toHaveTextContent('Operatsioon 1: Tahku ei saa pärast parandust mõõta');
    expect(ops().getByRole('listitem')).toHaveAttribute('data-invalid', 'true');
    expect(screen.getByTestId('plan-editor').querySelector('[data-facet-id="F3"]')).toHaveAttribute(
      'data-error',
      'true',
    );
  });

  it('409: "Mõõtmine muutus vahepeal" with a reload button; the operations stay', async () => {
    server.use(
      http.post('*/v1/admin/roof-requests/:id/measurement/corrections', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Mõõtmine on muutunud', status: 409, code: 'MEASUREMENT_CHANGED' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const { user, tools, ops } = await openCorrection();
    await user.selectOptions(tools.getByLabelText('Tahk'), 'F1');
    await user.click(tools.getByRole('button', { name: 'Täida sisselõige' }));

    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert).toHaveTextContent('Mõõtmine muutus vahepeal');
    server.resetHandlers(); // the reloaded measurement is current again
    await user.click(within(alert).getByRole('button', { name: 'Laadi uuesti' }));
    await waitFor(() => expect(screen.getByTestId('preview-total')).toHaveTextContent('245,2 m²'), WAIT);
    expect(ops().getAllByRole('listitem')).toHaveLength(1);
  });

  it('keeps the operations when leaving and reopening correction mode', async () => {
    const { user, tools, ops } = await openCorrection();
    await user.selectOptions(tools.getByLabelText('Tahk'), 'F1');
    await user.click(tools.getByRole('button', { name: 'Täida sisselõige' }));
    await user.click(screen.getByRole('button', { name: 'Välju parandusrežiimist' }));
    expect(screen.getByTestId('measurement-tables')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Paranda katust' }));
    expect(ops().getAllByRole('listitem')).toHaveLength(1);
  });
});
