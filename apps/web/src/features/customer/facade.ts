// Facade reading (CC-12): the types come from the contract.
export type {
  FacadeAccuracy,
  FacadeAppearance,
  FacadeEave,
  FacadeOpening,
  FacadeShelter,
  FacadeWall,
} from '@roofit/contracts';
import type { FacadeAppearance } from '@roofit/contracts';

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
