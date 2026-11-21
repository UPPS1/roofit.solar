#!/usr/bin/env node
// Spike tool (BE-0.1): geocode an Estonian address with the Land Board In-ADS
// gazetteer and download an orthophoto + nDSM (height) image around it, so a
// human or agent can verify the roof type. Not production code.
//
// Usage:
//   node spikes/roof-data/inspect-address.mjs [--out DIR] [--margin M] "Toompea tn 1, Tallinn" ...
//   node spikes/roof-data/inspect-address.mjs --xy 541965,6588803 [--size M]   (EPSG:3301 point)
//
// Prints one JSON object per address (stdout) and writes <slug>.ortho.png and
// <slug>.ndsm.png into --out (default: spikes/roof-data/out, git-ignored).

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const GAZETTEER = 'https://inaadress.maaamet.ee/inaadress/gazetteer';
const WMS = 'https://kaart.maaamet.ee/wms/fotokaart';

const args = process.argv.slice(2);
let outDir = 'spikes/roof-data/out';
let margin = 15; // metres added around the building bounding box
let size = 80; // metres, used with --xy
const queries = [];
const points = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--out') outDir = args[++i];
  else if (a === '--margin') margin = Number(args[++i]);
  else if (a === '--size') size = Number(args[++i]);
  else if (a === '--xy') points.push(args[++i].split(',').map(Number));
  else queries.push(a);
}
if (queries.length === 0 && points.length === 0) {
  console.error('usage: inspect-address.mjs [--out DIR] [--margin M] "<address>" ... | --xy X,Y [--size M]');
  process.exit(2);
}

const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

async function geocode(q) {
  const url = `${GAZETTEER}?address=${encodeURIComponent(q)}&results=3`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`gazetteer ${res.status}`);
  const body = await res.json();
  return body.addresses ?? [];
}

function parseBbox(s) {
  // "x1,y1 x2,y2 ..." (EPSG:3301 ring)
  const pts = s
    .trim()
    .split(/\s+/)
    .map((p) => p.split(',').map(Number));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

async function wmsImage(layer, bbox, file, styles = '') {
  const [minx, miny, maxx, maxy] = bbox;
  const w = maxx - minx;
  const h = maxy - miny;
  const px = 4; // pixels per metre (ortho is ~0.1–0.25 m/px, nDSM 1 m/px)
  const width = Math.min(1600, Math.round(w * px));
  const height = Math.min(1600, Math.round(h * px));
  const params = new URLSearchParams({
    service: 'WMS',
    version: '1.1.1',
    request: 'GetMap',
    layers: layer,
    styles,
    srs: 'EPSG:3301',
    bbox: bbox.join(','),
    width: String(width),
    height: String(height),
    format: 'image/png',
  });
  const res = await fetch(`${WMS}?${params}`, { signal: AbortSignal.timeout(30_000) });
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !type.startsWith('image/')) {
    throw new Error(`WMS ${layer} ${res.status} ${type}: ${(await res.text()).slice(0, 200)}`);
  }
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
}

async function images(name, bbox) {
  await mkdir(outDir, { recursive: true });
  const ortho = path.join(outDir, `${name}.ortho.png`);
  const ndsm = path.join(outDir, `${name}.ndsm.png`);
  await wmsImage('EESTIFOTO', bbox, ortho);
  await wmsImage('nDSM', bbox, ndsm);
  return { ortho, ndsm };
}

for (const q of queries) {
  try {
    const hits = await geocode(q);
    if (hits.length === 0) {
      console.log(JSON.stringify({ query: q, error: 'not found' }));
      continue;
    }
    const a = hits[0];
    const [minx, miny, maxx, maxy] = parseBbox(a.boundingbox);
    const bbox = [minx - margin, miny - margin, maxx + margin, maxy + margin].map((v) => Math.round(v));
    const name = slug(a.aadresstekst + '-' + a.omavalitsus);
    const files = await images(name, bbox);
    console.log(
      JSON.stringify({
        query: q,
        address: a.pikkaadress,
        objectType: a.liikVal, // EHITISHOONE = address of a building
        quality: a.kvaliteet,
        adsOid: a.ads_oid,
        ehrCode: a.liik === 'E' ? a.tunnus : null, // building register code
        lat: Number(a.viitepunkt_b),
        lng: Number(a.viitepunkt_l),
        x3301: Number(a.viitepunkt_x),
        y3301: Number(a.viitepunkt_y),
        bbox3301: bbox,
        alternatives: hits.slice(1).map((h) => h.pikkaadress),
        ...files,
      }),
    );
  } catch (err) {
    console.log(JSON.stringify({ query: q, error: String(err) }));
  }
}

for (const [x, y] of points) {
  const half = size / 2;
  const bbox = [x - half, y - half, x + half, y + half].map((v) => Math.round(v));
  const name = `xy-${Math.round(x)}-${Math.round(y)}`;
  try {
    const files = await images(name, bbox);
    console.log(JSON.stringify({ x3301: x, y3301: y, bbox3301: bbox, ...files }));
  } catch (err) {
    console.log(JSON.stringify({ x3301: x, y3301: y, error: String(err) }));
  }
}
