// MSW handlers for every operation in openapi.yaml. Responses come from fixtures; new requests run through
// a simulated state machine (store.ts). Paths start with `*` so any base URL works ('/api', 'http://…').
import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import type {
  CreateRoofRequest,
  LayoutParams,
  operations,
  Problem,
  PublicRoofRequest,
  RoofRequestDetail,
  RoofRequestListItem,
  UpdateRoofRequest,
  ValidationProblem,
} from '../index';
import { CONTRACT_VERSION } from '../index';
import { DEFAULT_SETBACKS, layoutPanels } from '../fixture-engine/layout';
import { readCaptures } from './captures';
import { addresses, buildings, layouts, measurements, products, staff } from './data';
import { scenarioOf, type Scenario } from './scenario';
import * as facade from './facade';
import * as oblique from './oblique';
import { samplePhotoBytes } from './sample-photo';
import * as store from './store';

export type OperationId = keyof operations;

const MOCK_SESSION = 'mock-session';
/**
 * The mocks' staff account. No working password is built into the package: the hosted web app ships
 * these mocks, so login only succeeds in Vitest, with the password from MOCK_STAFF_PASSWORD.
 */
export const MOCK_LOGIN = { email: 'admin@roofit.test', password: '' } as const;

function mockStaffPassword(): string {
  const env = typeof process !== 'undefined' ? process.env : undefined;
  return env?.VITEST ? (env.MOCK_STAFF_PASSWORD ?? '') : '';
}

// Error bodies are plain HttpResponse (not StrictResponse<Problem>) so a resolver can mix them with its
// typed success response without MSW inferring the success body type from the first `return`.
const problemJson = (body: Problem | ValidationProblem, headers: Record<string, string> = {}): HttpResponse =>
  new HttpResponse(JSON.stringify(body), {
    status: body.status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });

const problem = (status: number, title: string, code?: string, headers: Record<string, string> = {}) =>
  problemJson({ type: 'about:blank', title, status, ...(code ? { code } : {}) }, headers);

const validation = (errors: ValidationProblem['errors']) =>
  problemJson({
    type: 'about:blank',
    title: 'Valideerimise viga',
    status: 422,
    code: 'VALIDATION_FAILED',
    errors,
  });

async function wait(scenario: Scenario) {
  await delay(scenario === 'slow' ? 2500 : undefined);
}

const authed = (cookies: Record<string, string>) =>
  cookies.rf_session === MOCK_SESSION || store.session.loggedIn;

/** Building → fixture roof, like the API's fixture roof data provider (ehr-121388566 is Pilliroo tn 11). */
function roofIdOf(buildingId: string): string | null {
  if (buildingId === 'ehr-121388566') return 'pilliroo-11';
  return buildingId.startsWith('fixture-bld-') ? buildingId.slice('fixture-bld-'.length) : null;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function summaryOf(d: RoofRequestDetail): PublicRoofRequest['summary'] {
  if (d.measurementStatus !== 'measured' || !d.measurement || !d.layout) return null;
  return {
    roofAreaSlopedM2: d.measurement.totals.areaSlopedM2,
    usableAreaM2: d.layout.totals.usableAreaM2,
    panelCount: d.layout.totals.panelCount,
    kwp: d.layout.totals.kwp,
    annualKwh: d.layout.totals.annualKwh,
  };
}

/** CC-4: what the customer's 3D view needs; same conditions as the summary. */
function roofViewOf(d: RoofRequestDetail): PublicRoofRequest['roofView'] {
  if (d.measurementStatus !== 'measured' || !d.measurement || !d.layout) return null;
  return {
    footprint: d.measurement.building.footprint,
    facets: d.measurement.facets,
    edges: d.measurement.edges,
    panels: d.layout.panels,
    perFacet: d.layout.perFacet,
  };
}

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

/** Pixel size of an uploaded photo where the runtime can decode it (browser), otherwise a typical size. */
async function sizeOf(file: File): Promise<{ widthPx: number; heightPx: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { widthPx: bitmap.width, heightPx: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { widthPx: 1568, heightPx: 1176 };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sameParams(a: LayoutParams, b: LayoutParams): boolean {
  const norm = (p: LayoutParams) =>
    JSON.stringify({
      productId: p.productId,
      setbacks: { ...DEFAULT_SETBACKS, ...p.setbacks },
      mounting: p.mounting ?? 'along_slope',
      includeFacetIds: p.includeFacetIds ? [...p.includeFacetIds].sort() : null,
      minFacetAreaM2: p.minFacetAreaM2 ?? 4,
    });
  return norm(a) === norm(b);
}

export const handlersByOperation: Record<OperationId, HttpHandler> = {
  getHealth: http.get('*/health', () =>
    HttpResponse.json({ status: 'ok' as const, version: CONTRACT_VERSION }),
  ),

  searchAddresses: http.get('*/v1/addresses/search', async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    const url = new URL(request.url);
    const q = url.searchParams.get('q') ?? '';
    const limit = Math.min(10, Math.max(1, Number(url.searchParams.get('limit') ?? 8)));
    if (q.trim().length < 3)
      return problem(400, 'Otsingusõna peab olema vähemalt 3 märki', 'QUERY_TOO_SHORT');
    if (scenario === 'errors') return problem(502, 'Aadressiteenus ei vastanud', 'UPSTREAM_TIMEOUT');
    if (scenario === 'empty') return HttpResponse.json({ items: [] });
    const tokens = normalize(q)
      .split(/[\s,]+/)
      .filter(Boolean);
    const items = addresses
      .filter((a) => tokens.every((t) => normalize(a.label).includes(t)))
      .slice(0, limit);
    return HttpResponse.json({ items });
  }),

  findBuildings: http.get('*/v1/buildings', async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    const url = new URL(request.url);
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng))
      return problem(400, 'lat ja lng on kohustuslikud', 'BAD_REQUEST');
    if (scenario === 'errors') return problem(502, 'Hoonete teenus ei vastanud', 'UPSTREAM_TIMEOUT');
    if (scenario === 'empty') return HttpResponse.json({ items: [] });
    const distM = (a: { lat: number; lng: number }) =>
      Math.hypot((a.lat - lat) * 111_320, (a.lng - lng) * 111_320 * Math.cos((lat * Math.PI) / 180));
    const nearest = [...addresses].sort((a, b) => distM(a) - distM(b))[0];
    const items =
      nearest && distM(nearest) < 300
        ? (buildings.find((b) => b.addressId === nearest.id)?.candidates ?? [])
        : [];
    return HttpResponse.json({ items });
  }),

  // CC-5: roof preview before a request. Same building → roof mapping as the API's fixture provider.
  getBuildingRoof: http.get('*/v1/buildings/:buildingId/roof', async ({ request, params, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    if (scenario === 'errors') return problem(502, 'Hoonete teenus ei vastanud', 'UPSTREAM_TIMEOUT');
    const buildingId = String(params.buildingId);
    const roofId = roofIdOf(buildingId);
    const measurement = roofId ? measurements[roofId] : undefined;
    if (!roofId || !measurement) return problem(404, 'Hoone kohta pole katuse 3D-andmeid', 'NO_ROOF_DATA');
    const layout = layouts[roofId];
    return HttpResponse.json({
      buildingId,
      measurement: structuredClone(measurement),
      layout: layout ? structuredClone(layout) : null,
    });
  }),

  previewBuildingLayout: http.post(
    '*/v1/buildings/:buildingId/layout',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const roofId = roofIdOf(String(params.buildingId));
      const measurement = roofId ? measurements[roofId] : undefined;
      if (!roofId || !measurement) return problem(404, 'Hoone kohta pole katuse 3D-andmeid', 'NO_ROOF_DATA');
      const body = (await request.json().catch(() => null)) as Partial<LayoutParams> | null;
      const product = products.find((p) => p.id === body?.productId);
      if (!product) return validation([{ field: 'productId', message: 'Tundmatu toode' }]);
      const params2: LayoutParams = {
        productId: product.id,
        setbacks: { ...DEFAULT_SETBACKS, ...(body?.setbacks ?? {}) },
        mounting: body?.mounting ?? 'along_slope',
        includeFacetIds: body?.includeFacetIds ?? null,
        minFacetAreaM2: body?.minFacetAreaM2 ?? 4,
      };
      const meta = { id: crypto.randomUUID(), createdAt: new Date(store.now()).toISOString() };
      const reference = layouts[roofId];
      return HttpResponse.json(
        reference && sameParams(reference.params, params2)
          ? { ...structuredClone(reference), ...meta }
          : layoutPanels(measurement, product, params2, meta),
      );
    },
  ),

  createRoofRequest: http.post('*/v1/roof-requests', async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    if (scenario === 'errors')
      return problem(429, 'Liiga palju päringuid, proovi hiljem uuesti', 'RATE_LIMITED', {
        'Retry-After': '60',
      });
    const body = (await request.json().catch(() => null)) as Partial<CreateRoofRequest> | null;
    const errors: ValidationProblem['errors'] = [];
    if (!body?.address?.id) errors.push({ field: 'address', message: 'Aadress on kohustuslik' });
    if (!body?.contact?.name || body.contact.name.trim().length < 2)
      errors.push({ field: 'contact.name', message: 'Nimi peab olema vähemalt 2 märki' });
    if (!body?.contact?.email || !EMAIL_RE.test(body.contact.email))
      errors.push({ field: 'contact.email', message: 'Vigane e-posti aadress' });
    if (body?.consent?.accepted !== true)
      errors.push({ field: 'consent.accepted', message: 'Nõusolek on kohustuslik' });
    if (body && body.buildingId === undefined)
      errors.push({ field: 'buildingId', message: 'buildingId on kohustuslik (võib olla null)' });
    if (errors.length) return validation(errors);
    const id = crypto.randomUUID();
    const publicToken = `mock-${crypto.randomUUID().replace(/-/g, '')}`;
    // Honeypot: answer 202 like a real request, store nothing (BE-4.1).
    if (body!.website)
      return HttpResponse.json({ id, publicToken, measurementStatus: 'queued' as const }, { status: 202 });
    const createdAt = new Date(store.now()).toISOString();
    const detail: RoofRequestDetail = {
      id,
      address: body!.address!,
      buildingId: body!.buildingId ?? null,
      contact: {
        name: body!.contact!.name,
        email: body!.contact!.email,
        phone: body!.contact!.phone ?? null,
      },
      notes: body!.notes ?? null,
      consent: { acceptedAt: createdAt, textVersion: body!.consent!.textVersion },
      measurementStatus: 'queued',
      measurementError: null,
      salesStatus: 'new',
      internalNotes: null,
      createdAt,
      updatedAt: createdAt,
      measurement: null,
      layout: null,
    };
    store.create(detail, publicToken, scenario);
    return HttpResponse.json(
      { id, publicToken, measurementStatus: store.current(id)!.detail.measurementStatus },
      { status: 202 },
    );
  }),

  getRoofRequestPublic: http.get('*/v1/roof-requests/:requestId', async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const token = new URL(request.url).searchParams.get('token');
    const e = store.current(String(params.requestId));
    if (!e || !token || e.token !== token) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
    const d = e.detail;
    return HttpResponse.json<PublicRoofRequest>({
      id: d.id,
      addressLabel: d.address.label,
      measurementStatus: d.measurementStatus,
      createdAt: d.createdAt,
      summary: summaryOf(d),
      roofView: roofViewOf(d),
      photoCount: store.photosOf(d.id).length,
    });
  }),

  // CC-7: optional customer photos. Same checks and limits as the API; stored in memory as they are.
  uploadRoofPhotos: http.post(
    '*/v1/roof-requests/:requestId/photos',
    async ({ request, params, cookies }) => {
      const scenario = scenarioOf(request, cookies);
      await wait(scenario);
      const token = new URL(request.url).searchParams.get('token');
      const e = store.current(String(params.requestId));
      if (!e || !token || e.token !== token) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      if (scenario === 'errors')
        return problem(429, 'Liiga palju päringuid, proovi hiljem uuesti', 'RATE_LIMITED', {
          'Retry-After': '60',
        });
      const form = await request.formData().catch(() => null);
      const files = (form?.getAll('photos') ?? []).filter((f): f is File => typeof f !== 'string');
      const errors: ValidationProblem['errors'] = [];
      if (form?.get('consent') !== 'true')
        errors.push({ field: 'consent', message: 'Fotode saatmiseks on vaja nõusolekut' });
      if (files.length === 0) errors.push({ field: 'photos', message: 'Lisa vähemalt üks foto' });
      const { captures, errors: captureErrors } = await readCaptures(form, files.length);
      errors.push(...captureErrors);
      if (errors.length) return validation(errors);
      if (files.length > store.MAX_PHOTOS || files.some((f) => f.size > store.MAX_PHOTO_BYTES))
        return problem(413, 'Foto on liiga suur (kuni 10 MB) või fotosid on liiga palju', 'PHOTO_TOO_LARGE');
      if (files.some((f) => !PHOTO_TYPES.has(f.type)))
        return problem(415, 'Fotot ei saa avada (JPEG, PNG, WebP või HEIC)', 'PHOTO_TYPE_UNSUPPORTED');
      const id = e.detail.id;
      if (store.photosOf(id).length + files.length > store.MAX_PHOTOS)
        return problem(409, 'Päringul saab olla kuni 10 fotot', 'PHOTO_LIMIT_REACHED');
      const items = store.addPhotos(
        id,
        await Promise.all(
          files.map(async (f, i) => ({
            bytes: new Uint8Array(await f.arrayBuffer()),
            type: f.type,
            capture: captures[i] ?? null,
            ...(await sizeOf(f)),
          })),
        ),
      );
      return HttpResponse.json(
        {
          items: items.map((p) => ({ id: p.id, createdAt: p.createdAt })),
          photoCount: store.photosOf(id).length,
          maxPhotos: store.MAX_PHOTOS,
        },
        { status: 201 },
      );
    },
  ),

  listProducts: http.get('*/v1/products', async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    return HttpResponse.json({ items: products });
  }),

  login: http.post('*/v1/auth/login', async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const body = (await request.json().catch(() => null)) as { email?: string; password?: string } | null;
    const password = mockStaffPassword();
    if (!password || body?.email !== MOCK_LOGIN.email || body?.password !== password)
      return problem(401, 'Vale e-post või parool', 'INVALID_CREDENTIALS');
    store.session.loggedIn = true;
    return HttpResponse.json(staff[0]!, {
      headers: { 'Set-Cookie': `rf_session=${MOCK_SESSION}; Path=/; SameSite=Lax` },
    });
  }),

  logout: http.post('*/v1/auth/logout', () => {
    store.session.loggedIn = false;
    return new HttpResponse(null, {
      status: 204,
      headers: { 'Set-Cookie': 'rf_session=; Path=/; Max-Age=0; SameSite=Lax' },
    });
  }),

  getMe: http.get('*/v1/auth/me', async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
    return HttpResponse.json(staff[0]!);
  }),

  listRoofRequests: http.get('*/v1/admin/roof-requests', async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') ?? 25)));
    const ms = url.searchParams.get('measurementStatus');
    const ss = url.searchParams.get('salesStatus');
    const q = normalize(url.searchParams.get('q') ?? '');
    let rows = scenario === 'empty' ? [] : store.all();
    if (ms) rows = rows.filter((r) => r.measurementStatus === ms);
    if (ss) rows = rows.filter((r) => r.salesStatus === ss);
    if (q)
      rows = rows.filter((r) =>
        [r.address.label, r.contact.name, r.contact.email].some((v) => normalize(v).includes(q)),
      );
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const items: RoofRequestListItem[] = rows.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
      id: r.id,
      addressLabel: r.address.label,
      contactName: r.contact.name,
      createdAt: r.createdAt,
      measurementStatus: r.measurementStatus,
      salesStatus: r.salesStatus,
      kwp: r.layout?.totals.kwp ?? null,
    }));
    return HttpResponse.json({ items, page, pageSize, total: rows.length });
  }),

  getRoofRequest: http.get('*/v1/admin/roof-requests/:requestId', async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
    const e = store.current(String(params.requestId));
    if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
    return HttpResponse.json(e.detail);
  }),

  updateRoofRequest: http.patch(
    '*/v1/admin/roof-requests/:requestId',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const e = store.current(String(params.requestId));
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      const body = ((await request.json().catch(() => null)) ?? {}) as UpdateRoofRequest;
      const errors: ValidationProblem['errors'] = [];
      const keys = Object.keys(body);
      if (keys.length === 0) errors.push({ field: '', message: 'Vähemalt üks väli on kohustuslik' });
      if (
        body.salesStatus !== undefined &&
        !['new', 'in_progress', 'quoted', 'closed'].includes(body.salesStatus)
      )
        errors.push({ field: 'salesStatus', message: 'Tundmatu müügistaatus' });
      if (typeof body.internalNotes === 'string' && body.internalNotes.length > 5000)
        errors.push({ field: 'internalNotes', message: 'Märkmed on liiga pikad (max 5000)' });
      if (errors.length) return validation(errors);
      if (body.salesStatus !== undefined) e.detail.salesStatus = body.salesStatus;
      if (body.internalNotes !== undefined) e.detail.internalNotes = body.internalNotes;
      e.detail.updatedAt = new Date(store.now()).toISOString();
      return HttpResponse.json(e.detail);
    },
  ),

  remeasureRoofRequest: http.post(
    '*/v1/admin/roof-requests/:requestId/remeasure',
    async ({ request, params, cookies }) => {
      const scenario = scenarioOf(request, cookies);
      await wait(scenario);
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const e = store.current(String(params.requestId));
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      if (['queued', 'measuring'].includes(e.detail.measurementStatus))
        return problem(409, 'Mõõtmine juba käib', 'MEASUREMENT_IN_PROGRESS');
      store.restart(e.detail.id, scenario);
      return HttpResponse.json(
        { measurementStatus: store.current(e.detail.id)!.detail.measurementStatus },
        { status: 202 },
      );
    },
  ),

  recomputeLayout: http.post(
    '*/v1/admin/roof-requests/:requestId/layout',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const e = store.current(String(params.requestId));
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      if (!e.detail.measurement || e.detail.measurementStatus !== 'measured')
        return problem(409, 'Mõõtmist pole või see käib', 'NO_MEASUREMENT');
      const body = (await request.json().catch(() => null)) as Partial<LayoutParams> | null;
      const product = products.find((p) => p.id === body?.productId);
      if (!product) return validation([{ field: 'productId', message: 'Tundmatu toode' }]);
      const params2: LayoutParams = {
        productId: product.id,
        setbacks: { ...DEFAULT_SETBACKS, ...(body?.setbacks ?? {}) },
        mounting: body?.mounting ?? 'along_slope',
        includeFacetIds: body?.includeFacetIds ?? null,
        minFacetAreaM2: body?.minFacetAreaM2 ?? 4,
      };
      const meta = { id: crypto.randomUUID(), createdAt: new Date(store.now()).toISOString() };
      // Same parameters as the fixture layout → return it (computed by roof-geometry, identical to the API).
      // Changed parameters → approximate with the mock layout engine.
      const measurementId = e.detail.measurement.id;
      const roofId = Object.keys(measurements).find((k) => measurements[k]!.id === measurementId);
      const reference = roofId ? layouts[roofId] : undefined;
      const layout =
        reference && sameParams(reference.params, params2)
          ? { ...structuredClone(reference), ...meta }
          : layoutPanels(e.detail.measurement, product, params2, meta);
      e.detail.layout = layout;
      e.detail.updatedAt = layout.createdAt;
      return HttpResponse.json(layout);
    },
  ),

  listRoofRefinements: http.get(
    '*/v1/admin/roof-requests/:requestId/refinements',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const id = String(params.requestId);
      if (!store.current(id)) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      return HttpResponse.json({ items: store.refinementsOf(id) });
    },
  ),

  startRoofRefinement: http.post(
    '*/v1/admin/roof-requests/:requestId/refinements',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const id = String(params.requestId);
      const e = store.current(id);
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      if (!e.detail.measurement || ['queued', 'measuring'].includes(e.detail.measurementStatus))
        return problem(409, 'Päringul pole valmis mõõtmist', 'NO_MEASUREMENT');
      if (store.refinementsOf(id).some((r) => r.status === 'queued' || r.status === 'running'))
        return problem(409, 'AI-täpsustus juba käib', 'REFINEMENT_RUNNING');
      return HttpResponse.json(store.startRefinement(id), { status: 202 });
    },
  ),

  // CC-8: AI review on the building step (public). Same simulated run as the admin review.
  listBuildingRefinements: http.get(
    '*/v1/buildings/:buildingId/refinements',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const buildingId = String(params.buildingId);
      const roofId = roofIdOf(buildingId);
      return HttpResponse.json({ items: roofId ? store.buildingRefinementsOf(buildingId, roofId) : [] });
    },
  ),

  // CC-9: photos on the building step (before a request). Checked like uploadRoofPhotos, not stored.
  uploadBuildingPhotos: http.post(
    '*/v1/buildings/:buildingId/photos',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const roofId = roofIdOf(String(params.buildingId));
      if (!roofId || !measurements[roofId])
        return problem(404, 'Hoone kohta pole katuse 3D-andmeid', 'NO_ROOF_DATA');
      const form = await request.formData().catch(() => null);
      const files = (form?.getAll('photos') ?? []).filter((f): f is File => typeof f !== 'string');
      const errors: ValidationProblem['errors'] = [];
      if (form?.get('consent') !== 'true')
        errors.push({ field: 'consent', message: 'Fotode saatmiseks on vaja nõusolekut' });
      if (files.length === 0) errors.push({ field: 'photos', message: 'Lisa vähemalt üks foto' });
      const { captures, errors: captureErrors } = await readCaptures(form, files.length);
      errors.push(...captureErrors);
      if (errors.length) return validation(errors);
      if (files.length > store.MAX_PHOTOS || files.some((f) => f.size > store.MAX_PHOTO_BYTES))
        return problem(413, 'Foto on liiga suur (kuni 10 MB) või fotosid on liiga palju', 'PHOTO_TOO_LARGE');
      if (files.some((f) => !PHOTO_TYPES.has(f.type)))
        return problem(415, 'Fotot ei saa avada (JPEG, PNG, WebP või HEIC)', 'PHOTO_TYPE_UNSUPPORTED');
      const createdAt = new Date(store.now()).toISOString();
      const items = files.map(() => ({ id: crypto.randomUUID(), createdAt }));
      // the mock keeps only the capture info (no bytes), so tests can read it back
      items.forEach((p, i) => store.keepBuildingCapture(p.id, captures[i] ?? null));
      return HttpResponse.json(
        {
          items,
          photoCount: files.length,
          maxPhotos: store.MAX_PHOTOS,
        },
        { status: 201 },
      );
    },
  ),

  startBuildingRefinement: http.post(
    '*/v1/buildings/:buildingId/refinements',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const buildingId = String(params.buildingId);
      const roofId = roofIdOf(buildingId);
      if (!roofId || !measurements[roofId])
        return problem(404, 'Hoone kohta pole katuse 3D-andmeid', 'NO_ROOF_DATA');
      return HttpResponse.json(store.startBuildingRefinement(buildingId, roofId), { status: 202 });
    },
  ),

  listRoofPhotos: http.get(
    '*/v1/admin/roof-requests/:requestId/photos',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const id = String(params.requestId);
      if (!store.current(id)) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      return HttpResponse.json({ items: store.photosOf(id) });
    },
  ),

  getRoofPhotoContent: http.get(
    '*/v1/admin/roof-requests/:requestId/photos/:photoId',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const content = store.photoContent(String(params.requestId), String(params.photoId));
      if (!content) return problem(404, 'Fotot ei leitud', 'NOT_FOUND');
      // the API always answers JPEG; the mock returns an uploaded file as it came
      return new HttpResponse(content.bytes.slice().buffer, {
        status: 200,
        headers: { 'Content-Type': content.type, 'Cache-Control': 'private, max-age=3600' },
      });
    },
  ),

  // ---------- CC-11: oblique aerial photos (roadmap A) ----------
  listObliquePhotos: http.get(
    '*/v1/admin/roof-requests/:requestId/oblique-photos',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const id = String(params.requestId);
      if (!store.current(id)) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      return HttpResponse.json(oblique.obliqueOf(id));
    },
  ),

  refreshObliquePhotos: http.post(
    '*/v1/admin/roof-requests/:requestId/oblique-photos',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const id = String(params.requestId);
      const e = store.current(id);
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      if (!e.detail.measurement || e.detail.measurementStatus !== 'measured')
        return problem(409, 'Mõõtmist pole või see käib', 'NO_MEASUREMENT');
      oblique.refreshOblique(id, new Date(store.now()));
      return new HttpResponse(null, { status: 202 });
    },
  ),

  getObliqueCrop: http.get(
    '*/v1/admin/roof-requests/:requestId/oblique-photos/:obliquePhotoId/crop',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      if (!oblique.obliqueCropPhoto(String(params.requestId), String(params.obliquePhotoId)))
        return problem(404, 'Väljalõiget ei leitud', 'NOT_FOUND');
      // the drawn sample photo stands in for the crop (same 640 × 480 as `crop`)
      return new HttpResponse(samplePhotoBytes().slice().buffer, {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
      });
    },
  ),

  correctObliquePose: http.post(
    '*/v1/admin/roof-requests/:requestId/oblique-photos/:obliquePhotoId/pose',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const body = await request.json().catch(() => null);
      const result = oblique.correctPose(String(params.requestId), String(params.obliquePhotoId), body);
      if (result.ok) return HttpResponse.json(result.photo);
      if ('errors' in result) return validation(result.errors);
      return result.status === 404
        ? problem(404, 'Fotot ei leitud', 'NOT_FOUND')
        : problem(409, 'Fotol pole väljalõiget', 'NO_CROP');
    },
  ),

  // ---------- CC-12: facade reading ----------
  getFacadePublic: http.get('*/v1/roof-requests/:requestId/facade', async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const token = new URL(request.url).searchParams.get('token');
    const e = store.current(String(params.requestId));
    if (!e || !token || e.token !== token) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
    const saved = facade.facadeOf(e.detail.id);
    return saved ? HttpResponse.json(saved) : problem(404, 'Fassaadi pole veel loetud', 'NO_FACADE');
  }),

  readFacadePublic: http.post(
    '*/v1/roof-requests/:requestId/facade',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const token = new URL(request.url).searchParams.get('token');
      const e = store.current(String(params.requestId));
      if (!e || !token || e.token !== token) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      return readFacadeOf(e.detail);
    },
  ),

  getFacade: http.get('*/v1/admin/roof-requests/:requestId/facade', async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
    const e = store.current(String(params.requestId));
    if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
    const saved = facade.facadeOf(e.detail.id);
    return saved ? HttpResponse.json(saved) : problem(404, 'Fassaadi pole veel loetud', 'NO_FACADE');
  }),

  readFacade: http.post(
    '*/v1/admin/roof-requests/:requestId/facade',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const e = store.current(String(params.requestId));
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      return readFacadeOf(e.detail);
    },
  ),
};

/** CC-12 / A3: a facade needs a measurement and photos — the customer's or the oblique house crops. */
function readFacadeOf(d: RoofRequestDetail) {
  if (!d.measurement || d.measurementStatus !== 'measured')
    return problem(409, 'Katus pole veel mõõdetud', 'NOT_MEASURED');
  const photos = store.photosOf(d.id).length;
  const crops = oblique.obliqueOf(d.id).items.filter((p) => p.crop).length;
  if (photos + crops === 0) return problem(409, 'Lisa enne fassaadi fotod', 'NO_PHOTOS');
  return HttpResponse.json(facade.readFacade(d.id, photos + crops));
}

export const handlers: HttpHandler[] = Object.values(handlersByOperation);
