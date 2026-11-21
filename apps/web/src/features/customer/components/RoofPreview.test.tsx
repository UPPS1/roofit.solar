import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { flowStore } from '../flow-store';
import { BuildingStep } from './BuildingStep';
import { RoofPreview } from './RoofPreview';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});
// WebGL is not available in jsdom; the 3D tab has its own tests in the admin feature.
vi.mock('@/components/roof/Roof3D', () => ({ default: () => <div data-testid="roof-3d" /> }));
vi.mock('./BuildingMap', () => ({ default: () => <div data-testid="building-map" /> }));

afterEach(() => {
  flowStore.reset();
  push.mockClear();
});

describe('RoofPreview (CC-5)', () => {
  it('switches between the building map and roof views without losing the selected building or preview', async () => {
    flowStore.setAddress({
      id: 'fixture-addr-1',
      label: 'Tamme tn 5, Tartu',
      lat: 58.3506,
      lng: 26.7164,
    });
    renderWithProviders(<BuildingStep />);
    const selected = (await screen.findByRole<HTMLInputElement>('radio', { checked: true })).value;
    const tabs = within(screen.getByRole('tablist', { name: 'Hoone ja katuse vaated' }));
    const view = (name: string) => tabs.getByRole('tab', { name });
    expect(view('Hoone kaart')).toHaveAttribute('aria-selected', 'true');
    expect(view('3D')).toBeEnabled();
    expect(view('Mõõdud')).toBeEnabled();

    const user = userEvent.setup();
    await user.click(view('Katuseplaan'));
    const plan = screen.getByRole('tabpanel', { name: 'Katuseplaan' });
    expect(await within(plan).findByTestId('roof-map')).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
    await user.keyboard('{Home}');
    expect(view('Hoone kaart')).toHaveFocus();
    expect(screen.getByRole<HTMLInputElement>('radio', { checked: true }).value).toBe(selected);

    await user.click(view('Paigutus'));
    const layout = within(screen.getByRole('tabpanel', { name: 'Paigutus' }));
    const before = (await layout.findByTestId('layout-summary')).textContent;
    await user.selectOptions(layout.getByLabelText('Paneel'), 'roofit-nuclick-210');
    await user.click(layout.getByRole('button', { name: /Arvuta uuesti/ }));
    await vi.waitFor(() => expect(layout.getByTestId('layout-summary').textContent).not.toBe(before));
    const after = layout.getByTestId('layout-summary').textContent;
    await user.click(view('Hoone kaart'));
    expect(screen.getByRole<HTMLInputElement>('radio', { checked: true }).value).toBe(selected);
    await user.click(view('Paigutus'));
    expect(
      within(screen.getByRole('tabpanel', { name: 'Paigutus' })).getByTestId('layout-summary'),
    ).toHaveTextContent(after!);
    await user.click(screen.getByRole('button', { name: 'See on minu maja' }));
    expect(flowStore.get().buildingId).toBe(selected);
    expect(push).toHaveBeenCalledWith('/paring/kontakt');
  });

  it('a building without roof data says it is measured by hand', async () => {
    renderWithProviders(<RoofPreview buildingId="fixture-bld-gable-10x8-30-shed" tab="map" />);
    expect(await screen.findByText('Selle hoone katust ei saa automaatselt mõõta')).toBeVisible();
  });
});
