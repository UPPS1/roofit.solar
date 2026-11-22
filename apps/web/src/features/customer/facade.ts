// Same shape as apps/api/src/facade/types.ts. The trial route is outside the OpenAPI client.

export type FacadeAccuracy = 'measured' | 'approximate';

export type FacadeOpening = {
  kind: 'window' | 'door';
  centerAlong: number;
  width: number;
  sill: number;
  height: number;
  /** Window in the gable triangle, above the eave. */
  gable?: boolean;
};

export type FacadeEave = {
  edgeKey: string;
  overhangM: number;
};

export type FacadeShelter = {
  wallId: string;
  edgeKey: string;
  centerAlong: number;
  width: number;
  depthM: number;
  heightM: number;
};

export type FacadeWall = {
  id: string;
  start: [number, number];
  end: [number, number];
  lengthM: number;
  heightM: number;
  facingDeg: number;
  openings: FacadeOpening[];
  /** Missing on an older saved reading: treat it as approximate. */
  accuracy?: FacadeAccuracy;
  /** The eave opens onto a porch: posts, not a solid wall. */
  open?: boolean;
};

export type FacadeAppearance = {
  summary: string;
  confidence: number;
  note: string;
  wallColor: string;
  roofColor: string;
  eaveOverhangM: number;
  eaves?: FacadeEave[];
  shelters?: FacadeShelter[];
  photoCount: number;
  walls: FacadeWall[];
};

export type FacadeErrorCode =
  | 'NO_PHOTOS'
  | 'NOT_MEASURED'
  | 'NO_WALLS'
  | 'AI_DISABLED'
  | 'RATE_LIMITED'
  | 'UPSTREAM';

export class FacadeRequestError extends Error {
  constructor(
    readonly code: FacadeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FacadeRequestError';
  }
}

const pathOf = (requestId: string, token: string) =>
  `/api/v1/roof-requests/${encodeURIComponent(requestId)}/facade?token=${encodeURIComponent(token)}`;

async function problemCode(res: Response): Promise<{ code: string; detail: string }> {
  try {
    const body = (await res.json()) as { code?: string; detail?: string; title?: string };
    return { code: body.code ?? '', detail: body.detail || body.title || '' };
  } catch {
    return { code: '', detail: '' };
  }
}

function asError(status: number, code: string, detail: string): FacadeRequestError {
  if (status === 429 || code === 'RATE_LIMITED') return new FacadeRequestError('RATE_LIMITED', detail);
  if (code === 'NO_PHOTOS' || code === 'NOT_MEASURED' || code === 'NO_WALLS' || code === 'AI_DISABLED') {
    return new FacadeRequestError(code, detail);
  }
  return new FacadeRequestError('UPSTREAM', detail);
}

export async function fetchFacade(requestId: string, token: string): Promise<FacadeAppearance | null> {
  const res = await fetch(pathOf(requestId, token));
  if (res.status === 404) return null;
  if (!res.ok) {
    const problem = await problemCode(res);
    throw asError(res.status, problem.code, problem.detail);
  }
  return (await res.json()) as FacadeAppearance;
}

export async function readFacadePhotos(requestId: string, token: string): Promise<FacadeAppearance> {
  const res = await fetch(pathOf(requestId, token), { method: 'POST' });
  if (!res.ok) {
    const problem = await problemCode(res);
    throw asError(res.status, problem.code, problem.detail);
  }
  return (await res.json()) as FacadeAppearance;
}
