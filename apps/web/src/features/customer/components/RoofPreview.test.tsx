import layoutFixture from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import reviews from '@roofit/contracts/fixtures/refinements/pilliroo-11.json';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { RoofPreview } from './RoofPreview';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});
// WebGL is not available in jsdom; the 3D tab has its own tests in the admin feature.
vi.mock('@/components/roof/Roof3D', () => ({ default: () => <div data-testid="roof-3d" /> }));

describe('RoofPreview (CC-5)', () => {
  it('shows the admin tabs for the selected building and previews another layout', async () => {
    renderWithProviders(<RoofPreview buildingId="ehr-121388566" />);
    const preview = await screen.findByTestId('roof-preview');
    expect(await within(preview).findByRole('tab', { name: 'Kaart' })).toBeVisible();
    for (const name of ['3D', 'Mõõdud', 'Paigutus'])
      expect(within(preview).getByRole('tab', { name })).toBeEnabled();
    expect(within(preview).queryByRole('tab', { name: /Aruanne/ })).toBeNull();

    const user = userEvent.setup();
    await user.click(within(preview).getByRole('tab', { name: 'Paigutus' }));
    const before = (await within(preview).findByTestId('layout-summary')).textContent;
    await user.selectOptions(within(preview).getByLabelText('Paneel'), 'roofit-nuclick-210');
    await user.click(within(preview).getByRole('button', { name: /Arvuta uuesti/ }));
    await vi.waitFor(() =>
      expect(within(preview).getByTestId('layout-summary').textContent).not.toBe(before),
    );
  });

  it('starts the AI review by itself once the roof is measured (CC-8)', async () => {
    renderWithProviders(<RoofPreview buildingId="ehr-121388566" />);
    const preview = await screen.findByTestId('roof-preview');
    await userEvent.setup().click(await within(preview).findByRole('tab', { name: /^AI$/ }));
    // the review is already there without pressing the button
    expect(
      await within(preview).findByText(/AI-ülevaade on järjekorras|AI-agent vaatab katust ortofotol/),
    ).toBeVisible();
  });

  it('shows the new calculation when a completed AI review used different layout settings', async () => {
    const review = {
      ...reviews[0],
      refinedLayout: { ...layoutFixture, totals: { ...layoutFixture.totals, panelCount: 42 } },
    };
    server.use(
      http.get('*/v1/buildings/:buildingId/refinements', () => HttpResponse.json({ items: [review] })),
      http.post('*/v1/buildings/:buildingId/refinements', () => HttpResponse.json(review)),
    );
    const user = userEvent.setup();
    renderWithProviders(<RoofPreview buildingId="ehr-121388566" />);
    await screen.findByText(/AI paigutuse eelvaade: 42 paneeli/);
    await user.click(screen.getByRole('tab', { name: 'Paigutus' }));
    const summary = await screen.findByTestId('layout-summary');
    expect(within(summary).getByText('42', { exact: true })).toBeVisible();

    await user.selectOptions(screen.getByLabelText('Paneel'), 'roofit-nuclick-210');
    await user.click(screen.getByRole('button', { name: /Arvuta uuesti/ }));
    const showAi = screen.getByRole('checkbox', { name: 'Näita AI ettepanekuid' });
    await vi.waitFor(() => expect(showAi).not.toBeChecked());
    const recalculated = summary.textContent;
    expect(within(summary).queryByText('42', { exact: true })).not.toBeInTheDocument();

    await user.click(showAi);
    expect(screen.getByTestId('layout-summary').textContent).toBe(recalculated);
    expect(screen.getByText(/AI paigutus kasutab varasemaid seadeid/)).toBeVisible();
  });

  it('a building without roof data says it is measured by hand', async () => {
    renderWithProviders(<RoofPreview buildingId="fixture-bld-gable-10x8-30-shed" />);
    expect(await screen.findByText('Selle hoone katust ei saa automaatselt mõõta')).toBeVisible();
  });
});
