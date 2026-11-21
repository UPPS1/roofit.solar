import type { AddressSuggestion } from '@roofit/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { ContactForm } from './ContactForm';

// jsdom has no origin for relative fetch URLs: point the shared client at an absolute base.
vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

const address: AddressSuggestion = {
  id: 'ads-3759881',
  label: 'Pilliroo tn 11, Tammiste küla, Tori vald, Pärnu maakond',
  lat: 58.365,
  lng: 24.572,
};

function setup() {
  const onSubmitted = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(<ContactForm address={address} buildingId="ehr-121388566" onSubmitted={onSubmitted} />);
  const fill = async () => {
    await user.type(screen.getByLabelText('Nimi'), 'Mari Maasikas');
    await user.type(screen.getByLabelText('E-post'), 'mari@example.ee');
    await user.click(screen.getByRole('checkbox'));
  };
  const submit = () => user.click(screen.getByRole('button', { name: 'Saada päring' }));
  return { user, onSubmitted, fill, submit };
}

describe('ContactForm (FE-3)', () => {
  it('shows validation errors next to the fields and sends nothing', async () => {
    const onRequest = vi.fn();
    server.events.on('request:start', onRequest);
    const { submit, onSubmitted } = setup();
    await submit();
    expect(await screen.findByText('Sisesta nimi (vähemalt 2 märki).')).toBeVisible();
    expect(screen.getByLabelText('Nimi')).toHaveAccessibleDescription('Sisesta nimi (vähemalt 2 märki).');
    expect(screen.getByLabelText('E-post')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Päringu saatmiseks on vaja sinu nõusolekut.')).toBeVisible();
    expect(onRequest).not.toHaveBeenCalled();
    expect(onSubmitted).not.toHaveBeenCalled();
    server.events.removeAllListeners();
  });

  it('202: hands id and token on, once, even on a double click', async () => {
    let calls = 0;
    let body: unknown;
    server.use(
      http.post('*/v1/roof-requests', async ({ request }) => {
        calls++;
        body = await request.json();
        await delay(100);
        return HttpResponse.json(
          {
            id: '0b7c4f8e-2d1a-4c55-9f0e-1a2b3c4d5e6f',
            publicToken: 'tok-123456789012345678901',
            measurementStatus: 'queued',
          },
          { status: 202 },
        );
      }),
    );
    const { user, fill, onSubmitted } = setup();
    await fill();
    await user.dblClick(screen.getByRole('button', { name: 'Saada päring' }));
    await waitFor(() =>
      expect(onSubmitted).toHaveBeenCalledWith({
        id: '0b7c4f8e-2d1a-4c55-9f0e-1a2b3c4d5e6f',
        publicToken: 'tok-123456789012345678901',
      }),
    );
    expect(calls).toBe(1);
    expect(body).toMatchObject({
      address,
      buildingId: 'ehr-121388566',
      contact: { name: 'Mari Maasikas', email: 'mari@example.ee', phone: null },
      notes: null,
      consent: { accepted: true, textVersion: 'privacy-2026-11' },
    });
    expect(body).not.toHaveProperty('website');
  });

  it('422: puts the server message next to the field', async () => {
    server.use(
      http.post('*/v1/roof-requests', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Valideerimine ebaõnnestus',
            status: 422,
            code: 'VALIDATION_FAILED',
            errors: [{ field: 'contact.email', message: 'Selle domeeni e-post ei sobi' }],
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const { fill, submit, onSubmitted } = setup();
    await fill();
    await submit();
    expect(await screen.findByText('Selle domeeni e-post ei sobi')).toBeVisible();
    expect(screen.getByLabelText('E-post')).toHaveAccessibleDescription('Selle domeeni e-post ei sobi');
    expect(onSubmitted).not.toHaveBeenCalled();
  });

  it('429: tells how long to wait', async () => {
    server.use(
      http.post('*/v1/roof-requests', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Liiga palju päringuid', status: 429, code: 'RATE_LIMITED' },
          { status: 429, headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '30' } },
        ),
      ),
    );
    const { fill, submit, onSubmitted } = setup();
    await fill();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Proovi uuesti 30 sekundi pärast');
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Saada päring' })).toBeEnabled();
  });
});
