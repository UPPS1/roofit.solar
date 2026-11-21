// BE-6.1: the streaming CityGML splitter.
import { describe, expect, it } from 'vitest';
import { splitBuildings } from '../../src/lod2/import';

async function* chunks(text: string, size: number): AsyncGenerator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

async function collect(text: string, size: number): Promise<string[]> {
  const out: string[] = [];
  for await (const b of splitBuildings(chunks(text, size))) out.push(b);
  return out;
}

const building = (id: string, prefix = 'bldg:') =>
  `<${prefix}Building gml:id="${id}"><${prefix}BuildingPart gml:id="${id}-p"/><gml:posList>1 2 3</gml:posList></${prefix}Building>`;

const DOC = `<?xml version="1.0"?><core:CityModel xmlns:bldg="x">
  <core:cityObjectMember>${building('a')}</core:cityObjectMember>
  <core:cityObjectMember>${building('b')}</core:cityObjectMember>
  <core:cityObjectMember>${building('c', 'ns0:')}</core:cityObjectMember>
</core:CityModel>`;

describe('splitBuildings', () => {
  it.each([1, 7, 64, 100_000])('yields every building whole, whatever the chunk size (%i)', async (size) => {
    const out = await collect(DOC, size);
    expect(out).toEqual([building('a'), building('b'), building('c', 'ns0:')]);
  });

  it('does not stop at BuildingPart or BuildingInstallation elements', async () => {
    const out = await collect(DOC, 13);
    expect(out[0]).toContain('BuildingPart');
    expect(out[0]!.endsWith('</bldg:Building>')).toBe(true);
  });

  it('yields nothing for a document without buildings', async () => {
    expect(await collect('<core:CityModel>' + ' '.repeat(5000) + '</core:CityModel>', 100)).toEqual([]);
  });
});
