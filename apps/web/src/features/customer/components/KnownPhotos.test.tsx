import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../../../test/render';
import { server } from '../../../../test/server';
import { KnownPhotos } from './KnownPhotos';

const BUILDING = 'ehr-120667867';
const PHOTO = '0ba0fc21-8251-4dd8-82ed-678be8f728a0';

describe('KnownPhotos (photos that ship with one building)', () => {
  it('shows the saved photos of the known building, each linked to the full image', async () => {
    server.use(
      http.get('*/api/v1/buildings/:buildingId/known-appearance', () =>
        HttpResponse.json({ facade: {}, photos: [{ id: PHOTO, widthPx: 1600, heightPx: 1200 }] }),
      ),
    );
    renderWithProviders(<KnownPhotos buildingId={BUILDING} />);

    const img = await screen.findByRole('img', { name: 'Hoone foto 1' });
    const url = `/api/v1/buildings/${BUILDING}/known-appearance/photos/${PHOTO}`;
    expect(img).toHaveAttribute('src', url);
    expect(img.closest('a')).toHaveAttribute('href', url);
    expect(screen.getByRole('heading', { name: 'Selle hoone fotod' })).toBeInTheDocument();
  });

  it('shows nothing for other buildings (404)', async () => {
    let asked = false;
    server.use(
      http.get('*/api/v1/buildings/:buildingId/known-appearance', () => {
        asked = true;
        return new HttpResponse(null, { status: 404 });
      }),
    );
    renderWithProviders(<KnownPhotos buildingId="ehr-1" />);
    await waitFor(() => expect(asked).toBe(true));
    await new Promise((r) => setTimeout(r, 20)); // let the query settle
    expect(screen.queryByTestId('known-building-photos')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
