import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { MeasurePanel } from './MeasurePanel';
import type { Measure3D } from '@/components/roof/Roof3D';

const measures: Measure3D[] = [
  { id: 'a', a: [0, 0, 0], b: [3, 4, 0] }, // 5 m: 3 m across, 4 m up
  { id: 'b', a: [0, 2, 0], b: [0, 2, -14.6] }, // ridge-like: flat
];

describe('MeasurePanel (3D point-to-point measuring)', () => {
  it('lists total, horizontal and vertical lengths; removes and clears', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    const onClear = vi.fn();
    const onToggle = vi.fn();
    renderWithProviders(
      <MeasurePanel active onToggle={onToggle} measures={measures} onRemove={onRemove} onClear={onClear} />,
    );
    const items = within(screen.getByTestId('measure-list')).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('5,0 m');
    expect(items[0]).toHaveTextContent('horisontaalselt 3,0 m · kõrgusvahe 4,0 m');
    expect(items[1]).toHaveTextContent('14,6 m');
    expect(screen.getByRole('button', { name: 'Lõpeta mõõtmine' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Kustuta mõõtmine 2' }));
    expect(onRemove).toHaveBeenCalledWith('b');
    await user.click(screen.getByRole('button', { name: 'Tühjenda' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('shows the start button and an empty note without measurements', () => {
    renderWithProviders(
      <MeasurePanel active={false} onToggle={vi.fn()} measures={[]} onRemove={vi.fn()} onClear={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Mõõda punktist punkti' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByText('Mõõtmisi pole.')).toBeVisible();
  });

  it('chooses roof or facade while measuring; the facade hint tells what the parts mean', async () => {
    const user = userEvent.setup();
    const onSurface = vi.fn();
    const { rerender } = renderWithProviders(
      <MeasurePanel
        active
        onToggle={vi.fn()}
        surface="roof"
        onSurface={onSurface}
        measures={[]}
        onRemove={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Mida mõõta' });
    expect(within(group).getByRole('radio', { name: 'Katus' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(group).getByRole('radio', { name: 'Fassaad' }));
    expect(onSurface).toHaveBeenCalledWith('facade');

    rerender(
      <MeasurePanel
        active
        onToggle={vi.fn()}
        surface="facade"
        onSurface={onSurface}
        measures={[]}
        onRemove={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Fassaad' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/horisontaalne osa akna laius ja vertikaalne kõrgus/)).toBeVisible();
  });
});
