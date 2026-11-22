// Roofit.Solar integrated solar roofs: official data from roofit.solar (Solar roof panels and Coloured
// solar roof panels pages, and the data sheets on the Downloads page, versions 2026-10/11). No prices are
// published; the planner shows "X" until someone enters them. Kept in the web app for now; the API's
// Product only has a name, size and power (moving the catalog to the API is a later contract change).

export type ColorKey = 'black' | 'ironGrey' | 'paleGreen' | 'terracotta';
export type ProfileKey = 'clickSeam' | 'doubleSeam';
export type CategoryKey = 'solar' | 'metal';

export interface CatalogVariant {
  color: ColorKey;
  /** CSS colour for the swatch and the 3D model (approximation of the RAL / coating colour). */
  hex: string;
  /** Coating or RAL code as published. */
  code: string;
  powerW: number;
  /** Effective roof coverage along the slope, mm. */
  lengthMm: number;
  weightKg: number;
  /** Module efficiency, %. */
  efficiencyPct: number;
  /** Other published module size of this variant. */
  also?: { powerW: number; lengthMm: number; weightKg: number };
}

export interface CatalogProduct {
  id: string;
  name: string;
  manufacturer: 'roofit';
  category: CategoryKey;
  /** Products with the same system can share a roof; a different system replaces the current one. */
  system: 'rf-nuclick' | 'rf-velario';
  profile: ProfileKey;
  /** Effective roof coverage across the slope, mm. */
  coverWidthMm: number;
  minPitchDeg: number;
  variants: readonly CatalogVariant[];
  dataSheets: readonly { key: 'dataSheet' | 'coloursDataSheet'; url: string }[];
}

export const MANUFACTURERS = {
  roofit: { name: 'Roofit.Solar', url: 'https://roofit.solar/solar-roof/solar-roof-panels/' },
} as const;

/** Shared by every Roofit.Solar product above (data sheets). */
export const ROOFIT_SPECS = {
  cells: 'TOPCon',
  fireRating: 'Class A (BROOF t1)',
  powerWarrantyYears: 25,
  productWarrantyYears: 10,
  minPitchDeg: 10,
} as const;

const DS = 'https://roofit.solar/wp-content/uploads/';
const COLOURED = { lengthMm: 1409, weightKg: 10.4 } as const;

export const CATALOG: readonly CatalogProduct[] = [
  {
    id: 'nuclick',
    name: 'NuClick® 2.0',
    manufacturer: 'roofit',
    category: 'solar',
    system: 'rf-nuclick',
    profile: 'clickSeam',
    coverWidthMm: 475,
    minPitchDeg: 10,
    variants: [
      {
        color: 'black',
        hex: '#15181b',
        code: 'RR33',
        powerW: 180,
        lengthMm: 2051,
        weightKg: 15.5,
        efficiencyPct: 19.1,
        also: { powerW: 120, lengthMm: 1409, weightKg: 11.0 },
      },
      {
        color: 'ironGrey',
        hex: '#4d5559',
        code: 'RAL 7011',
        powerW: 114,
        lengthMm: 1409,
        weightKg: 11.0,
        efficiencyPct: 17.6,
      },
      {
        color: 'paleGreen',
        hex: '#7f9e78',
        code: 'RAL 6021',
        powerW: 96,
        lengthMm: 1409,
        weightKg: 11.0,
        efficiencyPct: 14.8,
      },
      {
        color: 'terracotta',
        hex: '#874430',
        code: 'RAL 8004',
        powerW: 88,
        lengthMm: 1409,
        weightKg: 11.0,
        efficiencyPct: 13.6,
      },
    ],
    dataSheets: [
      { key: 'dataSheet', url: `${DS}2025/09/nuclick-2-0-datasheets-2026-10-v1.pdf` },
      { key: 'coloursDataSheet', url: `${DS}2025/08/nuclick-2-0-colours-eng-2026-11-v1.pdf` },
    ],
  },
  {
    id: 'velario',
    name: 'Velario® Slim',
    manufacturer: 'roofit',
    category: 'solar',
    system: 'rf-velario',
    profile: 'doubleSeam',
    coverWidthMm: 470,
    minPitchDeg: 10,
    variants: [
      {
        color: 'black',
        hex: '#121417',
        code: 'RAL 9005',
        powerW: 180,
        lengthMm: 2051,
        weightKg: 14.6,
        efficiencyPct: 19.1,
        also: { powerW: 120, lengthMm: 1409, weightKg: 10.4 },
      },
    ],
    dataSheets: [{ key: 'dataSheet', url: `${DS}2025/08/velario-slim-2026-10-v1.pdf` }],
  },
  ...(
    [
      ['velario-iron-grey', 'Velario® Slim Iron Grey', 'ironGrey', '#4d5559', 'RAL 7011', 114, 17.6],
      ['velario-pale-green', 'Velario® Slim Pale Green', 'paleGreen', '#7f9e78', 'RAL 6021', 96, 14.8],
      ['velario-terracotta', 'Velario® Slim Terracotta', 'terracotta', '#874430', 'RAL 8004', 88, 13.6],
    ] as const
  ).map(
    ([id, name, color, hex, code, powerW, efficiencyPct]): CatalogProduct => ({
      id,
      name,
      manufacturer: 'roofit',
      category: 'solar',
      system: 'rf-velario',
      profile: 'doubleSeam',
      coverWidthMm: 470,
      minPitchDeg: 10,
      variants: [{ color, hex, code, powerW, efficiencyPct, ...COLOURED }],
      dataSheets: [{ key: 'coloursDataSheet', url: `${DS}2025/06/velario-slim-2026-10-v1.pdf` }],
    }),
  ),
];

export const productById = (id: string) => CATALOG.find((p) => p.id === id) ?? CATALOG[0]!;
