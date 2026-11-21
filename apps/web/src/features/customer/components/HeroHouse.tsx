'use client';

// The landing page's floating 3D house (House X hero): a real Estonian building (Pilliroo tn 11,
// contract fixture from Maa- ja Ruumiamet LOD2) with its solar panels, slowly turning.
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import layout from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import measurement from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/cn';

const Roof3D = dynamic(() => import('@/components/roof/Roof3D'), { ssr: false });
const LAYERS = { walls: true, panels: true, edges: false };
const noop = () => {};

export function HeroHouse({ className }: { className?: string }) {
  return (
    <Roof3D
      measurement={measurement as RoofMeasurement}
      layout={layout as PanelLayout}
      selectedFacetId={null}
      onSelectFacet={noop}
      layers={LAYERS}
      bare
      className={cn('aspect-[4/3] w-full', className)}
    />
  );
}
