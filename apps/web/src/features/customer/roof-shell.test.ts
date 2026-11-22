import { describe, expect, it } from 'vitest';
import { ROOF_THICKNESS_M, buildRoofShell, type ShellEdgeIn, type ShellFacetIn } from './roof-shell';

// Ridge along x at y = 0, z = 4. Eaves at y = ±4, z = 2. Rise 2 m over a 4 m run.
const south: ShellFacetIn = {
  id: 'south',
  ring: [
    { key: 'SW', x: -5, y: -4, z: 2 },
    { key: 'SE', x: 5, y: -4, z: 2 },
    { key: 'RE', x: 5, y: 0, z: 4 },
    { key: 'RW', x: -5, y: 0, z: 4 },
  ],
};
const north: ShellFacetIn = {
  id: 'north',
  ring: [
    { key: 'NE', x: 5, y: 4, z: 2 },
    { key: 'NW', x: -5, y: 4, z: 2 },
    { key: 'RW', x: -5, y: 0, z: 4 },
    { key: 'RE', x: 5, y: 0, z: 4 },
  ],
};
const edges: ShellEdgeIn[] = [
  { type: 'eave', a: 'SW', b: 'SE' },
  { type: 'eave', a: 'NE', b: 'NW' },
  { type: 'ridge', a: 'RW', b: 'RE' },
  { type: 'rake', a: 'RW', b: 'SW' },
  { type: 'rake', a: 'RE', b: 'SE' },
  { type: 'rake', a: 'RW', b: 'NW' },
  { type: 'rake', a: 'RE', b: 'NE' },
];

describe('buildRoofShell', () => {
  it('keeps the LOD2 roof outline and pulls the walls inward', () => {
    const shell = buildRoofShell([south, north], edges, 0.5);
    const top = new Map(shell.facets[0]!.top.map((p, i) => [south.ring[i]!.key, p]));
    expect(top.get('RW')).toEqual({ x: -5, y: 0, z: 4 });
    expect(top.get('SW')).toEqual({ x: -5, y: -4, z: 2 });
    expect(top.get('SE')).toEqual({ x: 5, y: -4, z: 2 });
    const sw = shell.walls.get('SW')!;
    const se = shell.walls.get('SE')!;
    expect(sw.y).toBeCloseTo(-3.5);
    expect(se.y).toBeCloseTo(-3.5);
    expect(sw.x).toBeCloseTo(-4.5);
    expect(se.x).toBeCloseTo(4.5);
    expect(sw.z).toBeCloseTo(se.z);
    expect(sw.z).toBeGreaterThan(2);
  });

  it('does not move the outline when there is no overhang, and gives the roof a 10 cm slab', () => {
    const shell = buildRoofShell([south, north], edges, 0);
    const top = shell.facets[0]!.top;
    const bottom = shell.facets[0]!.bottom;
    expect(top.map((p) => p.z)).toEqual([2, 2, 4, 4]);
    for (let i = 0; i < top.length; i++) {
      const drop = Math.hypot(top[i]!.x - bottom[i]!.x, top[i]!.y - bottom[i]!.y, top[i]!.z - bottom[i]!.z);
      expect(drop).toBeCloseTo(ROOF_THICKNESS_M);
      expect(bottom[i]!.z).toBeLessThan(top[i]!.z);
    }
  });

  it('pulls one eave further in when that edge has its own overhang', () => {
    const shell = buildRoofShell([south, north], edges, 0.5, { 'SE|SW': 0.8 });
    const sw = shell.walls.get('SW')!;
    const nw = shell.walls.get('NW')!;
    expect(sw.y).toBeCloseTo(-3.2);
    expect(sw.x).toBeCloseTo(-4.5);
    expect(nw.y).toBeCloseTo(3.5);
  });

  it('fills both gables inside the roof rake, up to the ridge height', () => {
    const shell = buildRoofShell([south, north], edges, 0.5);
    expect(shell.gables).toHaveLength(2);
    for (const gable of shell.gables) {
      expect(Math.abs(gable.apex.x)).toBeCloseTo(4.5);
      expect(gable.apex.z).toBeLessThan(4);
      expect(gable.apex.z).toBeGreaterThan(3.8);
      expect(gable.feet[0].x).toBeCloseTo(gable.feet[1].x);
      expect(Math.abs(gable.feet[0].x)).toBeCloseTo(4.5);
      expect(gable.feet[0].z).toBeGreaterThan(2);
    }
  });
});
