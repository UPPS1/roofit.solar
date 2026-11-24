import type { RoofMeasurement } from '@roofit/contracts';
import measurementFixture from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { metresPerDegree } from '@/components/roof/plan-geometry';
import { api } from '@/lib/api';
import { renderWithProviders } from '../../../../test/render';
import { RequestDetail } from './RequestDetail';
import { MeasurementTables } from './MeasurementTables';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

const ids = Object.fromEntries(
  Object.entries(tokens as Record<string, string>).map(([id, token]) => [
    token.replace('fixture-token-', ''),
    id,
  ]),
);

// Admin endpoints need a session (the mock's test account, as MockSession does in the browser).
beforeEach(async () => {
  await api.POST('/v1/auth/login', { body: { email: 'admin@roofit.test', password: 'password123' } });
});

describe('RequestDetail (FE-6)', () => {
  it.each(Object.entries(ids))('opens %s without errors', async (_name, id) => {
    renderWithProviders(<RequestDetail requestId={id} />);
    expect(await screen.findByTestId('request-detail')).toBeVisible();
    expect(screen.queryByText('Päringu laadimine ebaõnnestus.')).not.toBeInTheDocument();
  });

  it('"Mõõda uuesti" puts a measured request back in the queue and is off while it measures', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RequestDetail requestId={ids['measured-gable-10x8-30']!} />);
    const button = await screen.findByRole('button', { name: 'Mõõda uuesti' });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByText(/Mõõtmine: Järjekorras/)).toBeVisible();
    expect(await screen.findByText('Mõõtmine on järjekorras.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mõõda uuesti' })).toBeDisabled();
  });

  it('gable-10x8-30 tables match the domain document (§6)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RequestDetail requestId={ids['measured-gable-10x8-30']!} />);
    await user.click(await screen.findByRole('tab', { name: 'Mõõdud' }));
    const tables = screen.getByTestId('measurement-tables');
    const stat = (label: string) =>
      within(tables).getAllByText(label)[0]!.closest('div')!.querySelector('dd');
    expect(stat('Pindala kaldes')).toHaveTextContent('92,4 m²');
    expect(stat('hari')).toHaveTextContent('10,0 m');
    expect(stat('Vihmaveerenn kokku')).toHaveTextContent('20,0 m');
    expect(stat('Otsakorgid')).toHaveTextContent('4');
    expect(stat('Vihmaveetorud')).toHaveTextContent('2');
    expect(within(screen.getByTestId('facet-table')).getAllByRole('row')).toHaveLength(3);
  });

  it('hip-12x8-25: 4 facets, a ridge and 4 hips; map selection reaches the table', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RequestDetail requestId={ids['measured-hip-12x8-25']!} />);
    const map = await screen.findByTestId('roof-map');
    expect(map.querySelectorAll('[data-facet-id]')).toHaveLength(4);
    expect(map.querySelectorAll('[data-edge-type="ridge"]')).toHaveLength(1);
    expect(map.querySelectorAll('[data-edge-type="hip"]')).toHaveLength(4);

    await user.click(map.querySelector('[data-facet-id="F2"]')!);
    await user.click(screen.getByRole('tab', { name: 'Mõõdud' }));
    const row = within(screen.getByTestId('facet-table')).getByRole('row', { name: /^F2/ });
    expect(row).toHaveAttribute('aria-selected', 'true');
  });

  it('reports the footprint dimensions of a rotated rectangular obstacle', () => {
    const measurement = measurementFixture as RoofMeasurement;
    const [lon, lat] = measurement.building.footprint.coordinates[0]![0]!;
    const scale = metresPerDegree(lat!);
    const sin45 = Math.SQRT1_2;
    const ring = [
      [0, 0],
      [2, 0],
      [2, 1],
      [0, 1],
      [0, 0],
    ].map(([x = 0, y = 0]) => [lon! + ((x - y) * sin45) / scale.lon, lat! + ((x + y) * sin45) / scale.lat]);
    renderWithProviders(
      <MeasurementTables
        measurement={{
          ...measurement,
          obstacles: [
            {
              id: 'AI1',
              type: 'skylight',
              facetId: 'F2',
              polygon: { type: 'Polygon', coordinates: [ring] },
              heightM: null,
            },
          ],
        }}
        selectedFacetId={null}
        onSelectFacet={() => {}}
      />,
    );
    expect(screen.getByText('1,0 m × 2,0 m')).toBeVisible();
  });

  it('pilliroo-11: flat facets have no compass direction, sloped ones do', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RequestDetail requestId={ids['measured-pilliroo-11']!} />);
    await user.click(await screen.findByRole('tab', { name: 'Mõõdud' }));
    const table = screen.getByTestId('facet-table');
    const lastCell = (id: string) =>
      within(within(table).getByRole('row', { name: new RegExp(`^${id}`) }))
        .getAllByRole('cell')
        .at(-1);
    expect(lastCell('F1')).toHaveTextContent('loode');
    expect(lastCell('F2')).toHaveTextContent('kagu');
    expect(lastCell('F3')).toHaveTextContent(/^—$/);
    expect(lastCell('F4')).toHaveTextContent(/^—$/);
    expect(within(table).queryByText('lame')).not.toBeInTheDocument();
  });
});
