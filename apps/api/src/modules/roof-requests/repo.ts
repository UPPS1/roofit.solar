// Database access for roof requests (BE-2.3). The routes use only this module, never the client
// directly, so that queries and `include`s stay in one place.
import { createHash } from 'node:crypto';
import type { MeasurementStatus, SalesStatus } from '../../generated/prisma/client';
import type { Db } from '../../db';
import type { RoofRequestRow } from './mapper';

/** The public status token is compared by its hash; the token itself is never stored (BE-4.1). */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Newest measurement first, current layout only: what the mappers expect. */
const withCurrent = {
  measurements: { orderBy: { measuredAt: 'desc' }, take: 1 },
  layouts: { where: { isCurrent: true }, take: 1 },
} as const;

export type ListFilter = {
  measurementStatus?: MeasurementStatus;
  salesStatus?: SalesStatus;
  /** Matches the address label, the contact name or the contact e-mail (BE-7.2). */
  search?: string;
  page?: number;
  pageSize?: number;
};

export function createRoofRequestRepo(db: Db) {
  return {
    /** Admin detail, with the current measurement and layout. */
    async findById(id: string): Promise<RoofRequestRow | null> {
      return db.roofRequest.findUnique({ where: { id }, include: withCurrent });
    },

    /**
     * The customer's status page (BE-4.4). Looked up by id *and* token hash, so a wrong token is
     * indistinguishable from an unknown id (both 404).
     */
    async findByIdAndToken(id: string, token: string): Promise<RoofRequestRow | null> {
      return db.roofRequest.findFirst({
        where: { id, publicTokenHash: hashToken(token) },
        include: withCurrent,
      });
    },

    /** Admin list, newest first (BE-7.2). */
    async list(
      filter: ListFilter = {},
    ): Promise<{ items: RoofRequestRow[]; total: number; page: number; pageSize: number }> {
      const page = Math.max(1, filter.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 25));
      const search = filter.search?.trim();
      const where = {
        ...(filter.measurementStatus ? { measurementStatus: filter.measurementStatus } : {}),
        ...(filter.salesStatus ? { salesStatus: filter.salesStatus } : {}),
        ...(search
          ? {
              OR: [
                { address: { path: ['label'], string_contains: search } },
                { contact: { path: ['name'], string_contains: search } },
                { contactEmail: { contains: search.toLowerCase() } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        db.roofRequest.findMany({
          where,
          include: withCurrent,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.roofRequest.count({ where }),
      ]);
      return { items, total, page, pageSize };
    },

    /** How many requests this e-mail sent since `since` (the per-e-mail limit, BE-4.5). */
    async countByEmailSince(email: string, since: Date): Promise<number> {
      return db.roofRequest.count({
        where: { contactEmail: email.toLowerCase(), createdAt: { gte: since } },
      });
    },
  };
}

export type RoofRequestRepo = ReturnType<typeof createRoofRequestRepo>;
