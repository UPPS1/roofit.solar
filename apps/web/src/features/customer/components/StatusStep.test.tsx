import type { MeasurementStatus, PublicRoofRequest } from '@roofit/contracts';
import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { StatusStep } from './StatusStep';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});
vi.mock('@/features/customer/components/LayoutOverlay3D', () => ({
  default: () => <div data-testid="layout-overlay-3d" />,
}));

const fixture = (token: string) => {
  const id = Object.entries(tokens as Record<string, string>).find(([, t]) => t === token)?.[0];
  if (!id) throw new Error(`no fixture request with token ${token}`);
  return { id, token };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function respondWith(statuses: MeasurementStatus[]) {
  let calls = 0;
  server.use(
    http.get('*/v1/roof-requests/:requestId', ({ params }) => {
      const status = statuses[Math.min(calls, statuses.length - 1)]!;
      calls++;
      return HttpResponse.json<PublicRoofRequest>({
        id: String(params.requestId),
        addressLabel: 'Pilliroo tn 11, Tammiste küla, Tori vald, Pärnu maakond',
        measurementStatus: status,
        createdAt: '2026-11-21T10:00:00Z',
        summary:
          status === 'measured'
            ? {
                roofAreaSlopedM2: 238.04,
                usableAreaM2: 150.5,
                panelCount: 74,
                kwp: 31.08,
                annualKwh: 28123.4,
              }
            : null,
      });
    }),
  );
  return () => calls;
}

const ID = '0b7c4f8e-2d1a-4c55-9f0e-1a2b3c4d5e6f';
const TOKEN = 'tok-123456789012345678901';

describe('StatusStep (FE-4)', () => {
  it('measured: shows the summary in Estonian number format', async () => {
    const { id, token } = fixture('fixture-token-measured-pilliroo-11');
    renderWithProviders(<StatusStep requestId={id} token={token} />);
    expect(await screen.findByRole('heading', { name: 'Sinu katus on mõõdetud' })).toBeVisible();
    const cards = screen.getByTestId('status-summary');
    expect(within(cards).getByText('Paneele').nextSibling).toHaveTextContent(/^\d+$/);
    expect(within(cards).getByText('Võimsus').nextSibling).toHaveTextContent(/^\d+,\d{2} kWp$/);
    expect(within(cards).getByText('Katuse pindala').nextSibling).toHaveTextContent(/^\d+,\d m²$/);
    expect(screen.getByText(/Roofiti meeskond võtab sinuga ühendust/)).toBeVisible();

    // CC-4 + layout overlay: 3D building, Roofit panels, kWp HUD, layout per roof side
    expect(screen.getByRole('heading', { name: 'Sinu katus ja paneelid' })).toBeVisible();
    expect(screen.getByTestId('layout-overlay-legend')).toHaveTextContent('Hoone (LOD2)');
    expect(screen.getByTestId('layout-overlay-stats')).toHaveTextContent(/74 paneeli · 13,32 kWp/);
    const rows = within(screen.getByTestId('customer-layout-table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('paneele ei paigutata (põhjasuunaline)');
    expect(rows[1]).toHaveTextContent(/kagu.*58.*kWp.*kWh/);
  });

  it('needs_manual_review and failed have their own messages', async () => {
    const manual = fixture('fixture-token-needs-manual-review');
    const { unmount } = renderWithProviders(<StatusStep requestId={manual.id} token={manual.token} />);
    expect(await screen.findByRole('heading', { name: 'Mõõdame sinu katuse käsitsi' })).toBeVisible();
    unmount();

    const failed = fixture('fixture-token-failed0000');
    renderWithProviders(<StatusStep requestId={failed.id} token={failed.token} />);
    expect(await screen.findByRole('heading', { name: 'Vabandame, mõõtmine ebaõnnestus' })).toBeVisible();
  });

  it('a wrong token says the request was not found', async () => {
    const { id } = fixture('fixture-token-measured-pilliroo-11');
    renderWithProviders(<StatusStep requestId={id} token="wrong-token-wrong-token-0000" />);
    expect(await screen.findByRole('heading', { name: 'Päringut ei leitud' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Alusta uuesti' })).toHaveAttribute('href', '/');
  });

  it('polls until the status is final, then stops (FE-4.1)', async () => {
    const calls = respondWith(['queued', 'measuring', 'measured']);
    renderWithProviders(
      <StatusStep requestId={ID} token={TOKEN} pollOptions={{ intervalMs: 20, maxMs: 5_000 }} />,
    );
    expect(await screen.findByTestId('status-progress')).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Sinu katus on mõõdetud' })).toBeVisible();
    expect(within(screen.getByTestId('status-summary')).getByText('28 123 kWh')).toBeVisible();
    const afterFinal = calls();
    await sleep(150);
    expect(calls()).toBe(afterFinal);
    expect(afterFinal).toBe(3);
  });

  it('stops after the polling window and promises an e-mail', async () => {
    const calls = respondWith(['queued']);
    renderWithProviders(
      <StatusStep requestId={ID} token={TOKEN} pollOptions={{ intervalMs: 20, maxMs: 150 }} />,
    );
    expect(await screen.findByText('Võtab tavapärasest kauem')).toBeVisible();
    const atTimeout = calls();
    await sleep(150);
    expect(calls()).toBe(atTimeout);
    expect(screen.getByRole('button', { name: 'Kontrolli uuesti' })).toBeEnabled();
  });
});
