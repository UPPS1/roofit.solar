import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../test/render';
import { Button } from './Button';
import { Input } from './Input';
import { Tabs } from './Tabs';

describe('Button', () => {
  it('is disabled and busy while loading', async () => {
    const onClick = vi.fn();
    renderWithProviders(
      <Button loading onClick={onClick}>
        Saada
      </Button>,
    );
    const btn = screen.getByRole('button', { name: /saada/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Input', () => {
  it('links the error message to the field', () => {
    renderWithProviders(<Input label="E-post" error="Vigane e-posti aadress" />);
    const input = screen.getByLabelText('E-post');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Vigane e-posti aadress');
  });
});

describe('Tabs', () => {
  function Demo() {
    const [v, setV] = useState<'a' | 'b' | 'c'>('a');
    return (
      <Tabs
        label="Vahelehed"
        value={v}
        onChange={setV}
        items={[
          { value: 'a', label: 'Kaart' },
          { value: 'b', label: 'Mõõdud', disabled: true },
          { value: 'c', label: 'Paigutus' },
        ]}
      />
    );
  }

  it('moves with arrow keys and skips disabled tabs', async () => {
    renderWithProviders(<Demo />);
    const first = screen.getByRole('tab', { name: 'Kaart' });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Paigutus' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Paigutus' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(first).toHaveAttribute('aria-selected', 'true');
  });
});
