import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { renderWithProviders } from '../../../../test/render';
import { RequestDetail } from './RequestDetail';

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

async function openTab(id: string) {
  const user = userEvent.setup();
  renderWithProviders(<RequestDetail requestId={id} />);
  await user.click(await screen.findByRole('tab', { name: 'Kaldaerofotod' }));
  return { user, tab: await screen.findByTestId('oblique-tab') };
}

describe('oblique photos tab (A4, CC-11)', () => {
  it('pilliroo-11: walls, the house crop with the roof drawn on it, credit and pose, the other photos', async () => {
    const id = ids['measured-pilliroo-11']!;
    const { tab } = await openTab(id);
    const walls = within(tab).getByRole('group', { name: 'Fotod seina järgi' });
    expect(within(walls).getByRole('button', { name: 'Kõik (2)' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(walls).getByRole('button', { name: 'SE-1 · Kagukülg 131° (1)' })).toBeVisible();

    const card = within(tab).getByTestId('oblique-crop');
    const img = within(card).getByRole('img', { name: 'Maja kaldaerofotol 2024-05-03' });
    expect(img).toHaveAttribute(
      'src',
      `/api/v1/admin/roof-requests/${id}/oblique-photos/0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a01/crop`,
    );
    expect(within(card).getByText('Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet')).toBeVisible();
    expect(within(card).getByTestId('pose-badge')).toHaveTextContent('asend Fotoladu nurkade järgi (4,6 px)');
    expect(within(card).getByText(/Kaamera vaatab loodesse \(303°\)/)).toBeVisible();
    expect(within(card).getByTestId('oblique-outline').querySelectorAll('polygon')).toHaveLength(2);
    expect(within(tab).getByTestId('oblique-others')).toHaveTextContent('SW-4 parim');
    expect(within(tab).getByRole('link', { name: 'Avaandmete litsents' })).toHaveAttribute(
      'href',
      'https://geoportaal.maaruum.ee/avaandmete-litsents',
    );
  });

  it('correcting the pose: pick a corner, click where it is, four times, save', async () => {
    const { user, tab } = await openTab(ids['measured-pilliroo-11']!);
    const card = within(tab).getByTestId('oblique-crop');
    await user.click(within(card).getByRole('button', { name: 'Paranda asendit' }));
    const editor = within(card).getByTestId('pose-editor');
    const save = within(editor).getByRole('button', { name: 'Salvesta asend' });
    expect(save).toBeDisabled();
    expect(within(card).getAllByRole('button', { name: /^Katusenurk v/ })).toHaveLength(5);

    // the drawn roof is 18 px right and 12 px up of the house in the sample crop
    const photo = within(card).getByTestId('oblique-outline');
    const truth: [string, number, number][] = [
      ['v1', 90, 260],
      ['v2', 550, 260],
      ['v3', 322, 120],
      ['v4', 560, 250],
    ];
    for (const [corner, x, y] of truth) {
      await user.click(within(card).getByRole('button', { name: `Katusenurk ${corner}` }));
      expect(
        within(editor).getByText(`2. Vajuta fotol kohale, kus nurk ${corner} tegelikult on.`),
      ).toBeVisible();
      // jsdom draws the SVG at 0 × 0: clicks are taken 1:1 in crop pixels
      fireEvent.click(photo, { clientX: x, clientY: y });
    }
    expect(within(editor).getByText('Klõpse 4, vaja vähemalt 4.')).toBeVisible();
    expect(photo.querySelectorAll('[data-click]')).toHaveLength(4);

    await user.click(save);
    expect(await screen.findByText('Asend parandatud, keskmine viga 0 px.')).toBeVisible();
    expect(within(card).getByTestId('pose-badge')).toHaveTextContent('asend parandatud (viga 0 px)');
    expect(photo.querySelector('polygon')).toHaveAttribute('points', '90,260 550,260 322,120');
    expect(within(card).queryByTestId('pose-editor')).toBeNull();
  });

  it('a wall without a house crop shows its other photos; undo and cancel leave the pose as it was', async () => {
    const { user, tab } = await openTab(ids['measured-pilliroo-11']!);
    const card = within(tab).getByTestId('oblique-crop');
    await user.click(within(card).getByRole('button', { name: 'Paranda asendit' }));
    await user.click(within(card).getByRole('button', { name: 'Katusenurk v1' }));
    fireEvent.click(within(card).getByTestId('oblique-outline'), { clientX: 90, clientY: 260 });
    await user.click(within(card).getByRole('button', { name: 'Eemalda viimane' }));
    expect(within(card).getByText('Klõpse 0, vaja vähemalt 4.')).toBeVisible();
    await user.click(within(card).getByRole('button', { name: 'Tühista' }));
    expect(within(card).getByTestId('pose-badge')).toHaveTextContent('nurkade järgi');

    await user.click(within(tab).getByRole('button', { name: 'SW-4 · Edelakülg 222° (1)' }));
    expect(within(tab).queryByTestId('oblique-crop')).toBeNull();
    expect(within(tab).getByText('Selle seina kohta pole maja väljalõiget.')).toBeVisible();
    expect(within(tab).getByTestId('oblique-others')).toHaveTextContent('Kaldaerofoto 2024-05-03');
  });

  it('no photos yet: the empty state searches again', async () => {
    const { user, tab } = await openTab(ids['measured-flat-15x10']!);
    expect(within(tab).getByText('Kaldaerofotosid pole')).toBeVisible();
    await user.click(within(tab).getByRole('button', { name: 'Otsi uuesti' }));
    expect(
      await screen.findByText('Otsing on järjekorras. Uued fotod tulevad mõne minuti pärast.'),
    ).toBeVisible();
  });

  it('facade (CC-12): not read yet, then read from the photos — walls with openings, measured, from which photo', async () => {
    const { user, tab } = await openTab(ids['measured-pilliroo-11']!);
    const panel = within(tab).getByTestId('facade-panel');
    expect(await within(panel).findByText('Fassaadi pole veel loetud.')).toBeVisible();
    await user.click(within(panel).getByRole('button', { name: 'Loe fassaad' }));
    expect(await screen.findByText('Fassaad loetud.')).toBeVisible();
    const walls = within(panel).getByTestId('facade-walls');
    const se = walls.querySelector('[data-wall-id="SE-1"]') as HTMLElement;
    expect(se).toHaveTextContent('2 akent, 1 uks');
    expect(within(se).getByText('mõõdetud')).toBeVisible();
    expect(within(se).getByText('kaldaerofoto')).toBeVisible();
    const sw = walls.querySelector('[data-wall-id="SW-4"]') as HTMLElement;
    expect(sw).toHaveTextContent('2 akent, ust pole');
    expect(within(sw).getByText('kliendi foto')).toBeVisible();
    expect(within(panel).getByText('Kindlus 62%')).toBeVisible();
    expect(within(panel).getByRole('button', { name: 'Loe uuesti' })).toBeVisible();
  });

  it('facade: nothing to read without photos or oblique crops', async () => {
    const { user, tab } = await openTab(ids['measured-flat-15x10']!);
    const panel = within(tab).getByTestId('facade-panel');
    await user.click(await within(panel).findByRole('button', { name: 'Loe fassaad' }));
    expect(await screen.findByText('Pole kliendi fotosid ega kaldaerofotode väljalõikeid.')).toBeVisible();
  });
});
