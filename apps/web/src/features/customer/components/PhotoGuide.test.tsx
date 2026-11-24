import { File as NodeFile } from 'node:buffer';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import pilliroo from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import type { DeviceReading } from '../capture/side';
import { wallsOf } from '../capture/walls';
import { BuildingPhotoGuide } from './PhotoGuide';

vi.mock('@/lib/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api')>();
  return { ...mod, api: mod.createClient('http://localhost/api') };
});

// The phone's sensors: off by default, a test may switch them on with a reading.
const sensors = vi.hoisted(() => ({ status: 'off' as string, reading: {} as DeviceReading }));
vi.mock('../capture/sensors', () => ({
  useDeviceReading: () => ({
    status: sensors.status,
    reading: sensors.reading,
    enable: vi.fn(),
    snapshot: () => ({ ...sensors.reading }),
  }),
}));

const BUILDING = 'ehr-121388566'; // Pilliroo tn 11: roof data in the mocks
const jpeg = (name: string) =>
  new NodeFile([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: 'image/jpeg' }) as unknown as File;

// jsdom's FormData cannot be sent by Node's fetch; see PhotoUpload.test.tsx
const NodeFormData = (
  await new Response('a=1', { headers: { 'content-type': 'application/x-www-form-urlencoded' } }).formData()
).constructor;

beforeEach(() => {
  sensors.status = 'off';
  sensors.reading = {};
  vi.stubGlobal('FormData', NodeFormData);
  URL.createObjectURL = vi.fn((f: Blob) => `blob:${(f as File).name}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Sent = { photos: number; captures: unknown[] | null };
function captureUploads() {
  const sent: Sent[] = [];
  server.use(
    http.post('*/v1/buildings/:buildingId/photos', async ({ request }) => {
      const form = await request.formData();
      const part = form.get('captures');
      const captures = part ? JSON.parse(typeof part === 'string' ? part : await part.text()) : null;
      const photos = form.getAll('photos').length;
      sent.push({ photos, captures });
      return HttpResponse.json(
        {
          items: Array.from({ length: photos }, (_, i) => ({
            id: `0000000${i}-0000-4000-8000-000000000000`,
            createdAt: '2026-11-23T10:00:00Z',
          })),
          photoCount: photos,
          maxPhotos: 10,
        },
        { status: 201 },
      );
    }),
  );
  return sent;
}

async function openGuide(photoCount = 0) {
  const user = userEvent.setup({ applyAccept: false });
  const onUploaded = vi.fn();
  renderWithProviders(
    <BuildingPhotoGuide buildingId={BUILDING} photoCount={photoCount} onUploaded={onUploaded} />,
  );
  const section = await screen.findByTestId('photo-guide');
  return { user, section, onUploaded };
}

describe('photo guide (FE-11, CC-10)', () => {
  it('shows the plan with numbered spots and the first spot to photograph', async () => {
    const { section } = await openGuide();
    expect(within(section).getByRole('heading', { name: 'Pildista maja juhendi järgi' })).toBeVisible();
    expect(within(section).getByRole('img', { name: /Maja plaan/ })).toBeVisible();
    const spots = within(section).getAllByRole('button', { name: /^Vali koht \d+$/ });
    expect(spots.length).toBeGreaterThanOrEqual(6);
    expect(spots.length).toBeLessThanOrEqual(10);
    expect(within(section).getByText(`0 / ${spots.length} kohta pildistatud`)).toBeVisible();
    const active = within(section).getByTestId('active-spot');
    expect(within(active).getByRole('heading', { name: /^1\. \S+sein \(W1\) otse eest$/ })).toBeVisible();
    expect(within(active).getByText(/Seisa umbes \d+ m kaugusel seina keskkohast/)).toBeVisible();
    expect(within(section).getByRole('button', { name: 'Luba asukoht ja kompass' })).toBeVisible();
  });

  it('lists every spot step by step with where to point the phone, and copies the guide', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { user, section } = await openGuide();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const guide = within(section).getByTestId('guide-steps');
    await user.click(within(guide).getByText(/^Kogu juhend punkt-punktilt \(\d+ kohta\)/));
    const steps = within(guide)
      .getAllByRole('listitem')
      .filter((li) => li.closest('ol'));
    const spots = within(section).getAllByRole('button', { name: /^Vali koht \d+$/ });
    expect(steps).toHaveLength(spots.length);
    expect(steps[0]).toHaveTextContent(
      /^1\. \S+sein \(W1\) otse eestTelefon suunatud \S+\. Seisa umbes \d+ m/,
    );

    await user.click(within(guide).getByRole('button', { name: 'Kopeeri juhend' }));
    expect(writeText).toHaveBeenCalledOnce();
    const text = writeText.mock.calls[0]![0] as string;
    expect(text).toMatch(/^Maja pildistamise juhend\n/);
    expect(text).toContain('• Ära pildista inimesi ega autode numbrimärke.');
    expect(text).toContain(`Pildistamiskohad (${spots.length})`);
    expect(within(guide).getByRole('status')).toHaveTextContent('Juhend on kopeeritud');
  });

  it('without sensors a photo is tied by the spot and sent with its capture info', async () => {
    const sent = captureUploads();
    const { user, section, onUploaded } = await openGuide();
    await user.click(
      within(within(section).getByTestId('active-spot')).getByRole('button', { name: 'Pildista' }),
    );
    await user.upload(within(section).getByTestId('guide-input'), jpeg('sein.jpg'));

    const shot = await within(section).findByTestId('shot-W1');
    expect(within(shot).getByText(/^Seotud plaani järgi: \S+sein \(W1\)\.$/)).toBeVisible();
    expect(within(section).getByText(/^1 \/ \d+ kohta pildistatud$/)).toBeVisible();
    // the guide moved on to the next spot
    expect(within(within(section).getByTestId('active-spot')).getByRole('heading')).not.toHaveTextContent(
      /^1\./,
    );

    await user.click(within(section).getByRole('button', { name: 'Saada 1 foto' }));
    expect(within(section).getByText('Fotode saatmiseks on vaja sinu nõusolekut.')).toBeVisible();
    expect(sent).toHaveLength(0);
    await user.click(within(section).getByRole('checkbox', { name: /pildistamiskohta ja telefoni suunda/ }));
    await user.click(within(section).getByRole('button', { name: 'Saada 1 foto' }));

    expect(await within(section).findByText(/Aitäh! Saadetud on 1 foto\./)).toBeVisible();
    expect(onUploaded).toHaveBeenCalledWith(['00000000-0000-4000-8000-000000000000']);
    expect(sent).toHaveLength(1);
    const [capture] = sent[0]!.captures as Record<string, unknown>[];
    expect(capture).toMatchObject({ kind: 'wall', spotId: 'W1', sideSource: 'guide' });
    expect(capture!.walls).toHaveLength(1);
    expect(capture!.facingDeg).toBeGreaterThan(90);
    expect(capture!.facingDeg).toBeLessThan(270);
    expect(capture).not.toHaveProperty('camera');
  });

  it('when the phone saw another wall the customer chooses; the choice is sent', async () => {
    const sent = captureUploads();
    // compass turned 90° from the W1 spot: the phone looks at a side wall, not at W1
    const w1 = wallsOf(pilliroo.building.footprint).walls[0]!;
    const sideways = (w1.facingDeg + 270) % 360;
    sensors.status = 'on';
    sensors.reading = { headingDeg: sideways };
    const { user, section } = await openGuide();
    expect(within(section).getByTestId('sensor-status')).toHaveTextContent('Asukoht ja kompass on sees.');
    await user.click(
      within(within(section).getByTestId('active-spot')).getByRole('button', { name: 'Pildista' }),
    );
    await user.upload(within(section).getByTestId('guide-input'), jpeg('sein.jpg'));

    const shot = await within(section).findByTestId('shot-W1');
    expect(within(shot).getByText(/Telefoni järgi pildistasid hoopis/)).toBeVisible();
    await user.click(within(section).getByRole('checkbox'));
    await user.click(within(section).getByRole('button', { name: 'Saada 1 foto' }));
    expect(within(section).getByText(/Vali enne saatmist, millist seina/)).toBeVisible();
    expect(sent).toHaveLength(0);

    await user.click(within(shot).getByRole('button', { name: /^Ikka \S+sein \(W1\)$/ }));
    expect(within(shot).getByText(/^Sinu valik: \S+sein \(W1\)\.$/)).toBeVisible();
    await user.click(within(section).getByRole('button', { name: 'Saada 1 foto' }));
    await within(section).findByText(/Aitäh! Saadetud on 1 foto\./);
    const [capture] = sent[0]!.captures as Record<string, unknown>[];
    expect(capture).toMatchObject({ spotId: 'W1', sideSource: 'customer' });
    expect((capture!.camera as { headingDeg: number }).headingDeg).toBeCloseTo(sideways, 1);
  });

  it('the plan budget leaves room for the photos already stored', async () => {
    const { section } = await openGuide(7);
    expect(within(section).getAllByRole('button', { name: /^Vali koht \d+$/ })).toHaveLength(3);
  });
});
