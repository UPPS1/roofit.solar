// Layout parameters form (FE-7.1). Limits from the contract (LayoutParams, Setbacks): setbacks 0–3 m,
// minFacetAreaM2 ≥ 0. Numbers are typed the Estonian way ("0,3"), so fields are strings until submit.
// Error messages are keys under admin.layout.errors.*.
import type { LayoutParams, PanelLayout, Product } from '@roofit/contracts';
import { z } from 'zod';

export const SETBACK_KEYS = ['eaveM', 'ridgeM', 'rakeM', 'hipValleyM', 'obstacleM'] as const;
export type SetbackKey = (typeof SETBACK_KEYS)[number];

/** Contract defaults (Setbacks, LayoutParams). */
export const DEFAULT_PARAMS: Omit<LayoutParams, 'productId'> = {
  setbacks: { eaveM: 0.3, ridgeM: 0.3, rakeM: 0.3, hipValleyM: 0.3, obstacleM: 0.3 },
  mounting: 'along_slope',
  includeFacetIds: null,
  minFacetAreaM2: 4,
};

const DECIMAL = /^\d+(?:[.,]\d+)?$/;
const decimal = (max?: number) =>
  z
    .string()
    .trim()
    .regex(DECIMAL, 'number')
    .transform((s) => Number(s.replace(',', '.')))
    .refine((n) => max === undefined || n <= max, 'range');

export const layoutFormSchema = z
  .object({
    productId: z.string().min(1, 'product'),
    mounting: z.enum(['along_slope', 'across_slope']),
    eaveM: decimal(3),
    ridgeM: decimal(3),
    rakeM: decimal(3),
    hipValleyM: decimal(3),
    obstacleM: decimal(3),
    minFacetAreaM2: decimal(),
    auto: z.boolean(),
    includeFacetIds: z.array(z.string()),
  })
  .refine((v) => v.auto || v.includeFacetIds.length > 0, {
    message: 'noFacets',
    path: ['includeFacetIds'],
  });

export type LayoutFormInput = z.input<typeof layoutFormSchema>;
export type LayoutFormValues = z.output<typeof layoutFormSchema>;

/** 0.3 → "0,3" */
const et = (n: number | undefined, fallback: number) => String(n ?? fallback).replace('.', ',');

/** Form values from the current layout, or contract defaults with the first product. */
export function formDefaults(layout: PanelLayout | null, products: readonly Product[]): LayoutFormInput {
  const p = layout?.params;
  const s = p?.setbacks ?? DEFAULT_PARAMS.setbacks;
  const d = DEFAULT_PARAMS.setbacks;
  return {
    productId: p?.productId ?? products[0]?.id ?? '',
    mounting: p?.mounting ?? 'along_slope',
    eaveM: et(s.eaveM, d.eaveM),
    ridgeM: et(s.ridgeM, d.ridgeM),
    rakeM: et(s.rakeM, d.rakeM),
    hipValleyM: et(s.hipValleyM, d.hipValleyM),
    obstacleM: et(s.obstacleM, d.obstacleM),
    minFacetAreaM2: et(p?.minFacetAreaM2, DEFAULT_PARAMS.minFacetAreaM2 ?? 4),
    auto: !p?.includeFacetIds,
    includeFacetIds: p?.includeFacetIds ?? [],
  };
}

export function toLayoutParams(v: LayoutFormValues): LayoutParams {
  return {
    productId: v.productId,
    setbacks: {
      eaveM: v.eaveM,
      ridgeM: v.ridgeM,
      rakeM: v.rakeM,
      hipValleyM: v.hipValleyM,
      obstacleM: v.obstacleM,
    },
    mounting: v.mounting,
    includeFacetIds: v.auto ? null : v.includeFacetIds,
    minFacetAreaM2: v.minFacetAreaM2,
  };
}

/** 422 field paths from the API → form fields. */
export function serverField(path: string): keyof LayoutFormInput | null {
  if (path === 'productId' || path === 'mounting' || path === 'minFacetAreaM2') return path;
  if (path === 'includeFacetIds') return 'includeFacetIds';
  const m = /^setbacks\.(\w+)$/.exec(path);
  return m && (SETBACK_KEYS as readonly string[]).includes(m[1]!) ? (m[1] as SetbackKey) : null;
}
