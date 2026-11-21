import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { RequestDetail } from './RequestDetail';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

const chimneyId = Object.entries(tokens as Record<string, string>).find(
  ([, t]) => t === 'fixture-token-measured-gable-chimney',
)![0];

beforeEach(async () => {
  await api.POST('/v1/auth/login', { body: { email: 'admin@roofit.test', password: 'password123' } });
});

async function openLayoutTab() {
  const user = userEvent.setup();
  renderWithProviders(<RequestDetail requestId={chimneyId} />);
  await user.click(await screen.findByRole('tab', { name: 'Paigutus' }));
  await screen.findByTestId('layout-form');
  const panels = () =>
    within(screen.getByTestId('layout-summary')).getByText('Paneele').nextSibling?.textContent;
  return { user, panels };
}

describe('LayoutTab (FE-7)', () => {
  it('recalculates with new setbacks and updates the result without a reload', async () => {
    const { user, panels } = await openLayoutTab();
    expect(panels()).toBe('16');
    const obstacle = screen.getByLabelText('Takistused');
    await user.clear(obstacle);
    await user.type(obstacle, '1,0');
    expect(screen.getByText(/Parameetrid on muutunud/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Arvuta uuesti' }));
    await waitFor(() => expect(Number(panels())).toBeLessThan(16));
    expect(screen.queryByText(/Parameetrid on muutunud/)).not.toBeInTheDocument();
    expect(await screen.findByText(/Paigutus arvutati uuesti/)).toBeVisible();
  });

  it('checks setback limits before sending (0–3 m)', async () => {
    const onRequest = vi.fn();
    const { user } = await openLayoutTab();
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith('/layout')) onRequest();
    });
    const eave = screen.getByLabelText('Räästas');
    await user.clear(eave);
    await user.type(eave, '5');
    await user.click(screen.getByRole('button', { name: 'Arvuta uuesti' }));
    expect(await screen.findByText('Lubatud on 0–3 m.')).toBeVisible();
    expect(onRequest).not.toHaveBeenCalled();
    server.events.removeAllListeners();
  });

  it('409: explains why the layout cannot be computed', async () => {
    server.use(
      http.post('*/v1/admin/roof-requests/:id/layout', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Mõõtmist pole või see käib', status: 409, code: 'NO_MEASUREMENT' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const { user, panels } = await openLayoutTab();
    await user.click(screen.getByRole('button', { name: 'Arvuta uuesti' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mõõtmist pole või see käib');
    expect(panels()).toBe('16');
  });
});
