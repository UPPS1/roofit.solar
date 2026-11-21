import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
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
    await userEvent.setup().click(await within(preview).findByRole('tab', { name: 'AI', exact: true }));
    // the review is already there without pressing the button
    expect(
      await within(preview).findByText(/AI-ülevaade on järjekorras|AI-agent vaatab katust ortofotol/),
    ).toBeVisible();
  });

  it('a building without roof data says it is measured by hand', async () => {
    renderWithProviders(<RoofPreview buildingId="fixture-bld-gable-10x8-30-shed" />);
    expect(await screen.findByText('Selle hoone katust ei saa automaatselt mõõta')).toBeVisible();
  });
});
