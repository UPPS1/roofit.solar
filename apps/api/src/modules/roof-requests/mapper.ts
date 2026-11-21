// Database rows → contract DTOs (BE-2.3). The JSON columns already hold the contract shape
// (see prisma/schema.prisma), so a mapper only picks the fields of the DTO and formats the dates.
import type {
  MeasurementError,
  PanelLayout as PanelLayoutDto,
  PublicRoofRequest,
  PublicRoofView,
  RoofMeasurement as RoofMeasurementDto,
  RoofRequestDetail,
  RoofRequestListItem,
  RoofSummary,
} from '@roofit/contracts';
import type { PanelLayout, RoofMeasurement, RoofRequest } from '../../generated/prisma/client';

/** Contract dates are RFC 3339 in UTC. */
const iso = (d: Date): string => d.toISOString();

/** A request with the relations the mappers need. `layouts` holds at most the current layout. */
export type RoofRequestRow = RoofRequest & {
  measurements?: RoofMeasurement[];
  layouts?: PanelLayout[];
};

const addressOf = (row: RoofRequest) => row.address as RoofRequestDetail['address'];
const contactOf = (row: RoofRequest) => row.contact as RoofRequestDetail['contact'];
const currentMeasurement = (row: RoofRequestRow): RoofMeasurement | null => row.measurements?.[0] ?? null;
const currentLayout = (row: RoofRequestRow): PanelLayout | null =>
  row.layouts?.find((l) => l.isCurrent) ?? null;

export function toMeasurement(m: RoofMeasurement): RoofMeasurementDto {
  return {
    id: m.id,
    measuredAt: iso(m.measuredAt),
    source: m.source as RoofMeasurementDto['source'],
    building: m.building as RoofMeasurementDto['building'],
    facets: m.facets as RoofMeasurementDto['facets'],
    edges: m.edges as RoofMeasurementDto['edges'],
    obstacles: m.obstacles as RoofMeasurementDto['obstacles'],
    totals: m.totals as RoofMeasurementDto['totals'],
    drainage: m.drainage as RoofMeasurementDto['drainage'],
    warnings: m.warnings as RoofMeasurementDto['warnings'],
  };
}

export function toLayout(l: PanelLayout): PanelLayoutDto {
  return {
    id: l.id,
    productId: l.productId,
    params: l.params as PanelLayoutDto['params'],
    panels: l.panels as PanelLayoutDto['panels'],
    perFacet: l.perFacet as PanelLayoutDto['perFacet'],
    totals: l.totals as PanelLayoutDto['totals'],
    production: l.production as PanelLayoutDto['production'],
    createdAt: iso(l.createdAt),
  };
}

/** Admin detail: the request with its current measurement and layout. */
export function toDetail(row: RoofRequestRow): RoofRequestDetail {
  const measurement = currentMeasurement(row);
  const layout = currentLayout(row);
  return {
    id: row.id,
    address: addressOf(row),
    buildingId: row.buildingId,
    contact: contactOf(row),
    notes: row.notes,
    // the stored consent is the output shape { acceptedAt, textVersion }, not the input `Consent`
    consent: row.consent as RoofRequestDetail['consent'],
    measurementStatus: row.measurementStatus,
    measurementError: (row.measurementError as MeasurementError | null) ?? null,
    salesStatus: row.salesStatus,
    internalNotes: row.internalNotes,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    measurement: measurement === null ? null : toMeasurement(measurement),
    layout: layout === null ? null : toLayout(layout),
  };
}

/** Admin list row. `kwp` comes from the current layout (BE-7.2). */
export function toListItem(row: RoofRequestRow): RoofRequestListItem {
  const layout = currentLayout(row);
  return {
    id: row.id,
    addressLabel: addressOf(row).label,
    contactName: contactOf(row).name,
    createdAt: iso(row.createdAt),
    measurementStatus: row.measurementStatus,
    salesStatus: row.salesStatus,
    kwp: layout === null ? null : (layout.totals as PanelLayoutDto['totals']).kwp,
  };
}

/**
 * The customer's status page (BE-4.4): no contact or internal data. `summary` and `roofView` (CC-4:
 * roof shape and panels for the customer's 3D view) need both the measurement and the current
 * layout; `PUBLIC_SUMMARY_ENABLED=false` turns both off.
 */
export function toPublic(
  row: RoofRequestRow,
  opts: { summaryEnabled: boolean; photoCount?: number },
): PublicRoofRequest {
  return {
    id: row.id,
    addressLabel: addressOf(row).label,
    measurementStatus: row.measurementStatus,
    createdAt: iso(row.createdAt),
    summary: opts.summaryEnabled ? toSummary(row) : null,
    roofView: opts.summaryEnabled ? toRoofView(row) : null,
    // CC-7: how many photos the customer added (the status page shows the upload step with it)
    ...(opts.photoCount === undefined ? {} : { photoCount: opts.photoCount }),
  };
}

/** CC-4: what the customer's 3D view draws. Drainage, warnings, obstacles and the source stay staff-only. */
function toRoofView(row: RoofRequestRow): PublicRoofView | null {
  const measurement = currentMeasurement(row);
  const layout = currentLayout(row);
  if (measurement === null || layout === null) return null;
  return {
    footprint: (measurement.building as RoofMeasurementDto['building']).footprint,
    facets: measurement.facets as RoofMeasurementDto['facets'],
    edges: measurement.edges as RoofMeasurementDto['edges'],
    panels: layout.panels as PanelLayoutDto['panels'],
    perFacet: layout.perFacet as PanelLayoutDto['perFacet'],
  };
}

function toSummary(row: RoofRequestRow): RoofSummary | null {
  const measurement = currentMeasurement(row);
  const layout = currentLayout(row);
  if (measurement === null || layout === null) return null;
  const mTotals = measurement.totals as RoofMeasurementDto['totals'];
  const lTotals = layout.totals as PanelLayoutDto['totals'];
  return {
    roofAreaSlopedM2: mTotals.areaSlopedM2,
    usableAreaM2: lTotals.usableAreaM2,
    panelCount: lTotals.panelCount,
    kwp: lTotals.kwp,
    annualKwh: lTotals.annualKwh,
  };
}
