import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { LoginForm, safeNext } from './LoginForm';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

const assign = vi.fn();
const realLocation = window.location;
Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, assign } });
afterEach(() => assign.mockReset());

async function signIn(email: string, password: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('E-post'), email);
  await user.type(screen.getByLabelText('Parool'), password);
  await user.click(screen.getByRole('button', { name: 'Logi sisse' }));
}

describe('LoginForm (FE-5.1)', () => {
  it('the mock test account signs in and goes back to `next`', async () => {
    renderWithProviders(<LoginForm next="/admin/paringud/abc" />);
    await signIn('admin@roofit.test', 'password123');
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/admin/paringud/abc'));
  });

  it('a wrong password shows an error and stays on the page', async () => {
    renderWithProviders(<LoginForm next={null} />);
    await signIn('admin@roofit.test', 'wrong-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Vale e-post või parool.');
    expect(assign).not.toHaveBeenCalled();
  });

  it('empty fields are not sent', async () => {
    renderWithProviders(<LoginForm next={null} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Logi sisse' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Sisesta e-post ja parool.');
  });
});

describe('safeNext', () => {
  it('keeps admin paths and drops everything else', () => {
    expect(safeNext('/admin/paringud/x?tab=3d')).toBe('/admin/paringud/x?tab=3d');
    for (const bad of [null, '', 'https://evil.example', '//evil.example', '/paring/x', '/admin/login'])
      expect(safeNext(bad)).toMatch(/^\/admin\/paringud\//);
  });
});
