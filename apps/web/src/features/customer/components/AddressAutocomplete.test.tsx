import type { AddressSuggestion } from '@roofit/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { AddressAutocomplete } from './AddressAutocomplete';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

function Harness() {
  const [value, setValue] = useState<AddressSuggestion | null>(null);
  return (
    <>
      <AddressAutocomplete value={value} onSelect={setValue} onClear={() => setValue(null)} />
      <output data-testid="chosen">{value?.id ?? ''}</output>
    </>
  );
}

const field = () => screen.getByRole('combobox', { name: 'Maja aadress' });

describe('AddressAutocomplete (FE-1.2)', () => {
  it('works with the keyboard: ↓/↑ move, Enter picks, Esc clears', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(field(), 'pilliroo');

    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(2);
    expect(field()).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(field()).toHaveAttribute('aria-activedescendant', options[0]!.id);

    await user.keyboard('{Enter}');
    expect(screen.getByTestId('chosen')).toHaveTextContent('ads-3759881');
    expect(field()).toHaveValue('Pilliroo tn 11, Tammiste küla, Tori vald, Pärnu maakond');
    expect(field()).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('');
    expect(screen.getByTestId('chosen')).toBeEmptyDOMElement();
  });

  it('does not search before 3 characters', async () => {
    const onRequest = vi.fn();
    server.events.on('request:start', onRequest);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(field(), 'pi');
    await new Promise((r) => setTimeout(r, 400));
    expect(onRequest).not.toHaveBeenCalled();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    server.events.removeAllListeners();
  });

  it('says when nothing was found', async () => {
    server.use(http.get('*/v1/addresses/search', () => HttpResponse.json({ items: [] })));
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(field(), 'olematu');
    expect(
      await screen.findByText('Sellist aadressi ei leitud. Kontrolli kirjapilti.', { selector: 'div' }),
    ).toBeVisible();
    // Screen readers hear it too.
    expect(
      screen.getByText(/Sellist aadressi ei leitud/, { selector: 'p[role="status"]' }),
    ).toBeInTheDocument();
  });

  it('shows an error when the address service fails', async () => {
    server.use(
      http.get('*/v1/addresses/search', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Aadressiteenus ei vastanud', status: 502, code: 'UPSTREAM_TIMEOUT' },
          { status: 502, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(field(), 'tamme');
    await waitFor(() =>
      expect(screen.getByText(/Aadressiotsing ei vasta praegu/, { selector: 'div' })).toBeVisible(),
    );
  });
});
