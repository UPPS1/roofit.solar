// Database access for roof requests (BE-2.3). The routes use only this module, never the client
// directly, so that queries and `include`s stay in one place.
import { createHash, randomBytes } from 'node:crypto';
import type {
  AddressSuggestion,
  Contact,
  MeasurementError,
  PanelLayout,
  RoofMeasurement,
} from '@roofit/contracts';
import type { MeasurementStatus, SalesStatus } from '../../generated/prisma/client';
import { Prisma, type Db, type DbConnection } from '../../db';
import type { RoofRequestRow } from './mapper';

/** The public status token is compared by its hash; the token itself is never stored (BE-4.1). */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** 32 random bytes, base64url: 43 characters, which satisfies the contract's minLength 20. */
export const newPublicToken = (): string => randomBytes(32).toString('base64url');

export type CreateRoofRequestInput = {
  address: AddressSuggestion;
  buildingId: string | null;
  contact: Contact;
  notes: string | null;
  consent: { acceptedAt: string; textVersion: string };
  publicToken: string;
  /** Set straight away when the customer skipped the building step (BE-4.1). */
  measurementStatus?: MeasurementStatus;
  measurementError?: MeasurementError | null;
};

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

export function createRoofRequestRepo(db: Db | DbConnection) {
  // Reuse an existing transaction in tests/callers; a full client opens its own transaction.
  const atomic = <T>(run: (tx: Db) => Promise<T>): Promise<T> =>
    '$transaction' in db ? db.$transaction(run) : run(db);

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

    /**
     * Staff edit (BE-7.3): sales status and internal notes. A field left out stays as it is;
     * `internalNotes: null` clears the notes. Records who edited it. `null` when there is no such request.
     */
    async updateAdmin(
      id: string,
      patch: { salesStatus?: SalesStatus; internalNotes?: string | null },
      staffId: string,
    ): Promise<RoofRequestRow | null> {
      try {
        return await db.roofRequest.update({
          where: { id },
          data: {
            ...(patch.salesStatus !== undefined ? { salesStatus: patch.salesStatus } : {}),
            ...(patch.internalNotes !== undefined ? { internalNotes: patch.internalNotes } : {}),
            updatedById: staffId,
          },
          include: withCurrent,
        });
      } catch (err) {
        // P2025: record to update not found
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') return null;
        throw err;
      }
    },

    /** Stores a new request. Only the hash of `publicToken` is written. */
    async create(input: CreateRoofRequestInput): Promise<RoofRequestRow> {
      return db.roofRequest.create({
        data: {
          address: input.address,
          buildingId: input.buildingId,
          contact: input.contact,
          contactEmail: input.contact.email.toLowerCase(),
          notes: input.notes,
          consent: input.consent,
          measurementStatus: input.measurementStatus ?? 'queued',
          measurementError: input.measurementError ?? Prisma.DbNull,
          publicTokenHash: hashToken(input.publicToken),
        },
        include: withCurrent,
      });
    },

    /** Moves the request to `status` (the caller validates the transition with the state machine). */
    async setStatus(
      id: string,
      status: MeasurementStatus,
      error: MeasurementError | null = null,
    ): Promise<void> {
      await db.roofRequest.update({
        where: { id },
        data: { measurementStatus: status, measurementError: error ?? Prisma.DbNull },
      });
    },

    /**
     * Stores a measurement and, when there is one, the layout computed from it, and marks the
     * request measured. The new layout becomes the current one; any earlier layout is superseded
     * (at most one current layout per request — partial unique index, BE-2.1).
     */
    async saveMeasurement(
      requestId: string,
      measurement: Omit<RoofMeasurement, 'id'>,
      layout: Omit<PanelLayout, 'id' | 'createdAt'> | null,
      raw?: unknown,
    ): Promise<void> {
      return atomic(async (tx) => {
        const { measuredAt, ...m } = measurement;
        const stored = await tx.roofMeasurement.create({
          data: {
            requestId,
            measuredAt: new Date(measuredAt),
            ...m,
            raw: raw === undefined || raw === null ? Prisma.DbNull : (raw as Prisma.InputJsonValue),
          },
        });

        if (layout !== null) {
          await tx.panelLayout.updateMany({
            where: { requestId, isCurrent: true },
            data: { isCurrent: false },
          });
          await tx.panelLayout.create({
            data: {
              requestId,
              measurementId: stored.id,
              productId: layout.productId,
              params: layout.params,
              panels: layout.panels,
              perFacet: layout.perFacet,
              totals: layout.totals,
              production: layout.production,
              isCurrent: true,
            },
          });
        }

        await tx.roofRequest.update({
          where: { id: requestId },
          data: { measurementStatus: 'measured', measurementError: Prisma.DbNull },
        });
      });
    },

    /**
     * Stores `layout` as the request's current layout; the previous one stays as history with
     * `isCurrent = false` (BE-6.3). A concurrent save hits the partial unique index
     * `panel_layouts_one_current` (Prisma P2002), which the caller reports as a conflict.
     */
    async saveLayout(
      requestId: string,
      measurementId: string,
      layout: Omit<PanelLayout, 'id' | 'createdAt'>,
    ) {
      return atomic(async (tx) => {
        await tx.panelLayout.updateMany({
          where: { requestId, isCurrent: true },
          data: { isCurrent: false },
        });
        return tx.panelLayout.create({
          data: {
            requestId,
            measurementId,
            productId: layout.productId,
            params: layout.params,
            panels: layout.panels,
            perFacet: layout.perFacet,
            totals: layout.totals,
            production: layout.production,
            isCurrent: true,
          },
        });
      });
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
