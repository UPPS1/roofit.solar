// MSW handlers for every operation in openapi.yaml. Responses come from fixtures; new requests run through
// a simulated state machine (store.ts). Paths start with `*` so any base URL works ('/api', 'http://…').
import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import type {
  CorrectionResult,
  CreateRoofRequest,
  LayoutParams,
  MeasurementCorrection,
  MeasurementVersion,
  RoofMeasurement,
  operations,
  Problem,
  PublicRoofRequest,
  RoofRequestDetail,
  RoofRequestListItem,
  UpdateRoofRequest,
  ValidationProblem,
} from '../index';
import { CONTRACT_VERSION } from '../index';
import { DEFAULT_SETBACKS, defaultLayoutParams, layoutPanels } from '../fixture-engine/layout';
import { applyMockCorrections, CorrectionError } from './corrections';
import { addresses, buildings, exactCorrections, products, staff } from './data';
import { scenarioOf, type Scenario } from './scenario';
import * as store from './store';

export type OperationId = keyof operations;

const MOCK_SESSION = 'mock-session';
export const MOCK_LOGIN = { email: 'admin@roofit.test', password: 'password123' } as const;

// Error bodies are plain HttpResponse (not StrictResponse<Problem>) so a resolver can mix them with its
// typed success response without MSW inferring the success body type from the first `return`.
const problemJson = (body: Problem | ValidationProblem, headers: Record<string, string> = {}): HttpResponse =>
  new HttpResponse(JSON.stringify(body), {
    status: body.status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });

const problem = (status: number, title: string, code?: string, headers: Record<string, string> = {}) =>
  problemJson({ type: 'about:blank', title, status, ...(code ? { code } : {}) }, headers);

const validation = (errors: ValidationProblem['errors'], code = 'VALIDATION_FAILED') =>
  problemJson({
    type: 'about:blank',
    title: code === 'GEOMETRY_INVALID' ? 'Geomeetria viga' : 'Valideerimise viga',
    status: 422,
    code,
    errors,
  });

async function wait(scenario: Scenario) {
  await delay(scenario === 'slow' ? 2500 : undefined);
}

const authed = (cookies: Record<string, string>) =>
  cookies.rf_session === MOCK_SESSION || store.session.loggedIn;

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
    });
  }),

  listProducts: http.get('*/v1/products', async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    return HttpResponse.json({ items: products });
  }),

  login: http.post('*/v1/auth/login', async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const body = (await request.json().catch(() => null)) as { email?: string; password?: string } | null;
    if (body?.email !== MOCK_LOGIN.email || body?.password !== MOCK_LOGIN.password)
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
      const reference = store.referenceLayout(e.detail.id);
      const layout =
        reference && sameParams(reference.params, params2)
          ? { ...structuredClone(reference), ...meta }
          : layoutPanels(e.detail.measurement, product, params2, meta);
      e.detail.layout = layout;
      e.detail.updatedAt = layout.createdAt;
      return HttpResponse.json(layout);
    },
  ),

  correctMeasurement: http.post(
    '*/v1/admin/roof-requests/:requestId/measurement/corrections',
    async ({ request, params, cookies }) => {
      const scenario = scenarioOf(request, cookies);
      await wait(scenario);
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const e = store.current(String(params.requestId));
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      const base = e.detail.measurement;
      if (!base || e.detail.measurementStatus !== 'measured')
        return problem(409, 'Mõõtmist pole või see käib', 'NO_MEASUREMENT');
      const body = (await request.json().catch(() => null)) as Partial<MeasurementCorrection> | null;
      const errors: ValidationProblem['errors'] = [];
      if (typeof body?.baseMeasurementId !== 'string')
        errors.push({ field: 'baseMeasurementId', message: 'baseMeasurementId on kohustuslik' });
      if (!Array.isArray(body?.ops) || body.ops.length < 1 || body.ops.length > 50)
        errors.push({ field: 'ops', message: 'Operatsioone peab olema 1–50' });
      if (body?.note != null && (typeof body.note !== 'string' || body.note.length > 1000))
        errors.push({ field: 'note', message: 'Märkus on liiga pikk (max 1000)' });
      if (errors.length) return validation(errors);
      if (scenario === 'errors')
        return validation(
          [{ field: 'ops[0]', message: 'Tahku ei saa pärast parandust mõõta (mock)' }],
          'GEOMETRY_INVALID',
        );
      if (body!.baseMeasurementId !== base.id)
        return problem(409, 'Mõõtmine on vahepeal muutunud, laadi uuesti', 'MEASUREMENT_CHANGED');

      let corrected: RoofMeasurement;
      try {
        corrected = applyMockCorrections(base, body!.ops!);
      } catch (err) {
        if (err instanceof CorrectionError)
          return validation([{ field: err.field, message: err.message }], err.code);
        throw err;
      }
      // exact roof-geometry answer for a known correction of an uncorrected fixture
      const exact = exactCorrections.find(
        (x) =>
          x.measurement.correction?.baseMeasurementId === base.id &&
          JSON.stringify(x.measurement.correction.ops) === JSON.stringify(body!.ops),
      );
      const at = new Date(store.now()).toISOString();
      const measurement: RoofMeasurement = {
        ...structuredClone(exact?.measurement ?? corrected),
        id: crypto.randomUUID(),
        measuredAt: at,
        correction: {
          baseMeasurementId: base.id,
          ops: body!.ops!,
          note: body!.note ?? null,
          correctedAt: at,
          correctedBy: staff[0]!.name,
        },
      };
      const current = e.detail.layout?.params;
      const product = products.find((p) => p.id === current?.productId) ?? products[0]!;
      const layoutParams = current ?? defaultLayoutParams(product.id);
      const meta = { id: crypto.randomUUID(), createdAt: at };
      const layout =
        exact && sameParams(exact.layout.params, layoutParams)
          ? { ...structuredClone(exact.layout), ...meta }
          : layoutPanels(measurement, product, layoutParams, meta);
      if (!body!.dryRun) store.addVersion(e.detail.id, measurement, layout, exact?.layout);
      return HttpResponse.json<CorrectionResult>({ measurement, layout });
    },
  ),

  listMeasurements: http.get(
    '*/v1/admin/roof-requests/:requestId/measurements',
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, 'Pole sisse logitud', 'UNAUTHORIZED');
      const e = store.current(String(params.requestId));
      if (!e) return problem(404, 'Päringut ei leitud', 'NOT_FOUND');
      const items: MeasurementVersion[] = store.versions(e.detail.id).map((m) => ({
        id: m.id,
        measuredAt: m.measuredAt,
        provider: m.source.provider,
        areaSlopedM2: m.totals.areaSlopedM2,
        isCurrent: m.id === e.detail.measurement?.id,
        correction: m.correction ?? null,
      }));
      return HttpResponse.json({ items });
    },
  ),
};

export const handlers: HttpHandler[] = Object.values(handlersByOperation);
