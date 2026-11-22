import { describe, expect, it } from 'vitest';
import { lazFileName, sheetId } from '../../src/lidar/tile';
import { parseRoofedArea } from '../../src/roofed-areas/parse';
import { roofOutline } from '../../src/roofed-areas/outline';

describe('ALS tile name', () => {
  it('builds the 1:2000 sheet id the way the Land Board files are named', () => {
    expect(sheetId(659242, 6473202)).toBe('473659');
    expect(lazFileName(533480, 6469580, '2024 madal')).toBe('469533_2024_madal.laz');
    expect(lazFileName(533480, 6469580, null)).toBeNull();
  });
});

describe('roofed area outline', () => {
  it('keeps the roof rectangle and drops the floor', () => {
    const quad = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ];
    const outline = roofOutline([
      { ring: quad, meanZ: 2 },
      { ring: quad, meanZ: 5 },
    ]);
    expect(outline).toHaveLength(4);
    expect(outline!.map((p) => p.x).sort()).toEqual([0, 0, 4, 4]);
  });

  it('reads the ETAK name and the plan ring from a GenericCityObject', () => {
    const xml = `
      <gen:GenericCityObject gml:id="etak_8663232_katusealused">
        <core:externalObject><core:name>8663232</core:name></core:externalObject>
        <gml:posList>0 0 2  0 4 2  3 4 2  3 0 2  0 0 2</gml:posList>
        <gml:posList>0 0 5  3 0 5  3 4 5  0 4 5  0 0 5</gml:posList>
      </gen:GenericCityObject>`;
    const record = parseRoofedArea(xml, 'test.gml');
    expect(record?.id).toBe('8663232');
    expect(record!.ring).toHaveLength(4);
    const xs = record!.ring.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4, 1);
  });
});
