import type { PanelLayout, PublicRoofView, RoofMeasurement } from '@roofit/contracts';
import layoutJson from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { RoofResult } from './RoofResult';

vi.mock('@/features/customer/components/LayoutOverlay3D', () => ({
  default: () => <div data-testid="layout-overlay-3d" />,
}));

const measurement = measurementJson as RoofMeasurement;
const layout = layoutJson as PanelLayout;

const view: PublicRoofView = {
  footprint: measurement.building.footprint,
  facets: measurement.facets,
  edges: measurement.edges,
  panels: layout.panels,
  perFacet: layout.perFacet,
};

describe('RoofResult (customer 3D layout overlay)', () => {
  it('shows the LOD2 building + Roofit panel overlay chrome for Pilliroo tn 11', async () => {
    renderWithProviders(<RoofResult view={view} />);

    expect(screen.getByRole('heading', { name: 'Sinu katus ja paneelid' })).toBeVisible();
    expect(await screen.findByTestId('layout-overlay-3d')).toBeVisible();

    const legend = screen.getByTestId('layout-overlay-legend');
    expect(legend).toHaveTextContent('Hoone (LOD2)');
    expect(legend).toHaveTextContent('Roofiti paneelid');
    expect(legend).toHaveTextContent('Valitud katusepool');

    expect(screen.getByTestId('layout-overlay-stats')).toHaveTextContent(
      /74 paneeli · 13,32 kWp · 11 [\u00a0 ]?443 kWh\/aastas/,
    );

    expect(screen.getByRole('checkbox', { name: 'Näita paneele' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Näita seinu' })).toBeChecked();

    const rows = within(screen.getByTestId('customer-layout-table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('paneele ei paigutata (põhjasuunaline)');
    expect(rows[1]).toHaveTextContent(/kagu.*58/);
  });

  it('the panel overlay can be switched off without dropping the building', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RoofResult view={view} />);
    const panels = screen.getByRole('checkbox', { name: 'Näita paneele' });
    await user.click(panels);
    expect(panels).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Näita seinu' })).toBeChecked();
    expect(await screen.findByTestId('layout-overlay-3d')).toBeVisible();
  });
});
