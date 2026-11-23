import { File as NodeFile } from 'node:buffer';
import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { StatusStep } from './StatusStep';

vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});
vi.mock('@/features/customer/components/LayoutOverlay3D', () => ({
  default: () => <div data-testid="layout-overlay-3d" />,
}));

const PILLIROO = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured, one seeded photo in the mocks
const token = (tokens as Record<string, string>)[PILLIROO]!;
const jpeg = (name: string) =>
  new NodeFile([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: 'image/jpeg' }) as unknown as File;

// jsdom replaces FormData and File with its own, which Node's fetch (undici) cannot send; a browser
// has one kind. Use Node's: its FormData comes from a Response, its File from node:buffer.
const NodeFormData = (
  await new Response('a=1', {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  }).formData()
).constructor;

beforeEach(() => {
  vi.stubGlobal('FormData', NodeFormData);
  // jsdom has no object URLs
  URL.createObjectURL = vi.fn((f: Blob) => `blob:${(f as File).name}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openStatus() {
  const user = userEvent.setup({ applyAccept: false });
  renderWithProviders(<StatusStep requestId={PILLIROO} token={token} />);
  const section = await screen.findByTestId('photo-upload');
  return { user, section };
}

/** A request without a 3D model (manual review): the plain uploader, no photo guide (FE-11.4). */
function manualRequest(photoCount: number) {
  server.use(
    http.get('*/v1/roof-requests/:requestId', () =>
      HttpResponse.json({
        id: PILLIROO,
        addressLabel: 'Pilliroo tn 11',
        measurementStatus: 'needs_manual_review',
        createdAt: '2026-11-21T10:00:00Z',
        summary: null,
        roofView: null,
        photoCount,
      }),
    ),
  );
}
beforeEach(() => manualRequest(1));

describe('optional customer photos (AI-2, CC-7)', () => {
  it('is clearly optional and shows how many photos the request already has', async () => {
    const { section } = await openStatus();
    expect(within(section).getByRole('heading', { name: 'Lisa fotod oma katusest' })).toBeVisible();
    expect(within(section).getByText('Vabatahtlik')).toBeVisible();
    expect(within(section).getByText(/Pakkumise saad ka ilma fotodeta/)).toBeVisible();
    expect(await within(section).findByText(/Aitäh! Sinu päringul on 1 foto\./)).toBeVisible();
    expect(within(section).getByText(/Saad lisada veel 9/)).toBeVisible();
    // no consent line and no send button before a photo is chosen
    expect(within(section).queryByRole('checkbox')).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Saada fotod' })).toBeNull();
  });

  it('nothing is sent without consent; with it the photos are uploaded and counted', async () => {
    let sent: { consent: FormDataEntryValue | null; photos: number } | null = null;
    server.use(
      http.post('*/v1/roof-requests/:requestId/photos', async ({ request }) => {
        const form = await request.formData();
        sent = { consent: form.get('consent'), photos: form.getAll('photos').length };
        return HttpResponse.json(
          {
            items: [
              { id: '11111111-1111-4111-8111-111111111111', createdAt: '2026-11-21T12:00:00Z' },
              { id: '22222222-2222-4222-8222-222222222222', createdAt: '2026-11-21T12:00:00Z' },
            ],
            photoCount: 3,
            maxPhotos: 10,
          },
          { status: 201 },
        );
      }),
    );
    const { user, section } = await openStatus();
    await user.upload(within(section).getByTestId('photo-input'), [jpeg('katus-1.jpg'), jpeg('katus-2.jpg')]);
    expect(within(section).getByText('2 fotot valitud')).toBeVisible();
    expect(within(section).getAllByRole('button', { name: /Eemalda katus-/ })).toHaveLength(2);
    const consent = within(section).getByRole('checkbox', {
      name: /Nõustun, et Roofit ja tema AI-assistent/,
    });
    expect(consent).not.toBeChecked();

    await user.click(within(section).getByRole('button', { name: 'Saada fotod' }));
    expect(within(section).getByText('Fotode saatmiseks on vaja sinu nõusolekut.')).toBeVisible();
    expect(sent).toBeNull();

    await user.click(consent);
    await user.click(within(section).getByRole('button', { name: 'Saada fotod' }));
    expect(await within(section).findByText(/Aitäh! Sinu päringul on 3 fotot\./)).toBeVisible();
    expect(sent).toEqual({ consent: 'true', photos: 2 });
    expect(within(section).queryByTestId('photo-previews')).toBeNull();
  });

  it('a file that is not a photo is refused before upload; server errors are explained', async () => {
    server.use(
      http.post('*/v1/roof-requests/:requestId/photos', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unsupported Media Type',
            status: 415,
            code: 'PHOTO_TYPE_UNSUPPORTED',
          },
          { status: 415, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const { user, section } = await openStatus();
    const input = within(section).getByTestId('photo-input');
    await user.upload(
      input,
      new NodeFile(['%PDF'], 'leping.pdf', { type: 'application/pdf' }) as unknown as File,
    );
    expect(within(section).getByRole('alert')).toHaveTextContent('„leping.pdf“ ei ole foto.');

    await user.upload(input, jpeg('katus.heic'));
    await user.click(within(section).getByRole('checkbox'));
    await user.click(within(section).getByRole('button', { name: 'Saada fotod' }));
    expect(await within(section).findByText(/Mõnda fotot ei saanud avada/)).toBeVisible();
  });

  it('at the limit of 10 photos the step only says so', async () => {
    manualRequest(10);
    const { section } = await openStatus();
    expect(
      await within(section).findByText(/Oled lisanud suurima lubatud arvu fotosid \(10\)/),
    ).toBeVisible();
    expect(within(section).queryByTestId('photo-input')).toBeNull();
  });

  it('a measured request gets the photo guide with the house plan instead (FE-11.4)', async () => {
    server.resetHandlers(); // the seeded measured Pilliroo request, with roofView
    renderWithProviders(<StatusStep requestId={PILLIROO} token={token} />);
    const guide = await screen.findByTestId('photo-guide');
    expect(within(guide).getByRole('img', { name: /Maja plaan/ })).toBeVisible();
    // one photo is already stored: the plan leaves room for nine more
    const spots = within(guide).getAllByRole('button', { name: /^Vali koht \d+$/ });
    expect(spots.length).toBeLessThanOrEqual(9);
    expect(screen.queryByTestId('photo-upload')).toBeNull();
  });
});
