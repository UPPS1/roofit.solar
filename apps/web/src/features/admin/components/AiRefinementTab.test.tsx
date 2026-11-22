import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import layout from '@roofit/contracts/fixtures/layouts/flat-15x10.json';
import measurement from '@roofit/contracts/fixtures/measurements/flat-15x10.json';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { RequestDetail, RoofExplorer } from './RequestDetail';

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

beforeEach(async () => {
  await api.POST('/v1/auth/login', { body: { email: 'admin@roofit.test', password: 'password123' } });
});

async function openAiTab(id: string) {
  const user = userEvent.setup();
  renderWithProviders(<RequestDetail requestId={id} />);
  await user.click(await screen.findByRole('tab', { name: 'AI' }));
  return { user, tab: await screen.findByTestId('ai-tab') };
}

describe('AI tab (AI-1, CC-6)', () => {
  it('pilliroo-11: the real agent review (no obstacles, ground and tree shade from the height map)', async () => {
    const { tab } = await openAiTab(ids['measured-pilliroo-11']!);
    expect(await within(tab).findByTestId('ai-summary')).toHaveTextContent(/kõrgusmudeli/);
    expect(
      within(tab).getByTestId('roof-map').querySelectorAll('[data-testid="roof-suggestion"]'),
    ).toHaveLength(0);
    expect(within(tab).getByText('Agent ei leidnud takistusi, mida mõõtmises poleks.')).toBeVisible();
    expect(within(tab).getAllByText('varjus')).toHaveLength(2);
    expect(within(tab).getByText('muu')).toBeVisible();
    expect(within(tab).getByTestId('ai-impact')).toHaveTextContent('Ettepanekud paneelide arvu ei muuda.');
    expect(within(tab).getByRole('button', { name: 'Käivita uuesti' })).toBeEnabled();
  });

  it('a suggested chimney is drawn on the plan and its cost in panels is shown', async () => {
    const gable = measurement as RoofMeasurement;
    const ring = gable.facets[0]!.polygon.coordinates[0]!.slice(0, -1);
    const [lon, lat] = [0, 1].map((i) => ring.reduce((sum, p) => sum + p[i]!, 0) / ring.length) as [
      number,
      number,
    ];
    const d = 0.000006;
    server.use(
      http.get('*/v1/admin/roof-requests/:requestId/refinements', () =>
        HttpResponse.json({
          items: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              measurementId: gable.id,
              status: 'completed',
              createdAt: '2026-11-21T10:00:00Z',
              finishedAt: '2026-11-21T10:01:00Z',
              model: 'claude-opus-5-5',
              imagery: 'Testfoto',
              summary: 'Tahul F1 on korsten.',
              confidence: 0.8,
              obstacles: [
                {
                  id: 'AI1',
                  type: 'chimney',
                  polygon: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [lon - d, lat - d],
                        [lon + d, lat - d],
                        [lon + d, lat + d],
                        [lon - d, lat + d],
                        [lon - d, lat - d],
                      ],
                    ],
                  },
                  facetId: 'F1',
                  heightM: 1,
                  confidence: 0.9,
                  evidence: 'Korsten, vari loodes.',
                },
              ],
              facetFindings: [],
              layoutImpact: { panelCountBefore: 120, panelCountAfter: 118, kwpBefore: 21.6, kwpAfter: 21.24 },
              costUsd: 0.16,
              error: null,
            },
          ],
        }),
      ),
    );
    const { tab } = await openAiTab(ids['measured-flat-15x10']!);
    expect(await within(tab).findByTestId('ai-summary')).toHaveTextContent('Tahul F1 on korsten.');
    expect(
      within(tab).getByTestId('roof-map').querySelectorAll('[data-testid="roof-suggestion"]'),
    ).toHaveLength(1);
    expect(within(tab).getByText('korsten')).toBeVisible();
    expect(within(tab).getByTestId('ai-impact')).toHaveTextContent('2 paneeli vähem');
  });

  it('a request without reviews offers to start one; starting shows progress', async () => {
    const { user, tab } = await openAiTab(ids['measured-gable-10x8-30']!);
    expect(await within(tab).findByText('AI-ülevaadet pole veel tehtud')).toBeVisible();
    await user.click(within(tab).getByRole('button', { name: 'Käivita AI-ülevaade' }));
    expect(await within(tab).findByText('AI-ülevaade on järjekorras')).toBeVisible();
    expect(within(tab).getByRole('button', { name: 'Käivita uuesti' })).toBeDisabled();
  });

  it('customer photos (AI-2, CC-7): thumbnails; the ones the shown review saw are marked', async () => {
    const pilliroo = ids['measured-pilliroo-11']!;
    const { user, tab } = await openAiTab(pilliroo);
    const photos = await within(tab).findByTestId('ai-photos');
    const img = within(photos).getByRole('img', { name: 'Kliendi foto 1' });
    expect(img).toHaveAttribute(
      'src',
      expect.stringMatching(new RegExp(`^/api/v1/admin/roof-requests/${pilliroo}/photos/[0-9a-f-]{36}$`)),
    );
    expect(within(tab).getByText('Kliendi fotod (1)')).toBeVisible();
    // the seeded review ran before the photo
    expect(within(photos).queryByText('AI nägi')).toBeNull();

    await user.click(within(tab).getByRole('button', { name: 'Käivita uuesti' }));
    expect(await within(tab).findByText('AI-ülevaade on järjekorras')).toBeVisible();
    expect(await within(photos).findByText('AI nägi')).toBeVisible();
  });

  it('without customer photos the tab says that adding them is up to the customer', async () => {
    const { tab } = await openAiTab(ids['measured-gable-10x8-30']!);
    expect(await within(tab).findByText(/Klient pole fotosid lisanud/)).toBeVisible();
  });

  it('AI_DISABLED from the API is explained', async () => {
    server.use(
      http.post('*/v1/admin/roof-requests/:requestId/refinements', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Conflict', status: 409, code: 'AI_DISABLED' },
          { status: 409, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const { user, tab } = await openAiTab(ids['measured-hip-12x8-25']!);
    await user.click(await within(tab).findByRole('button', { name: 'Käivita AI-ülevaade' }));
    expect(await within(tab).findByRole('alert')).toHaveTextContent('AI-agent pole seadistatud');
  });

  it('the customer building step (no stored request) has no AI tab', () => {
    renderWithProviders(
      <RoofExplorer
        source={{ measurement: measurement as RoofMeasurement, layout: layout as PanelLayout }}
        recompute={{ mutateAsync: async () => layout as PanelLayout, isPending: false }}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Paigutus' })).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'AI' })).not.toBeInTheDocument();
  });
});
