#!/usr/bin/env node
// BE-0.5 spike: read a Maa- ja Ruumiamet LAZ 1.4 file in Node with laz-perf (WASM).
// Not production code. Usage:
//
//   node read-laz.mjs FILE.laz [--bbox minE,minN,maxE,maxN] [--out crop.las]
//
// Prints the header (version, point format, count, scale/offset, bbox, CRS VLR, LASzip chunking),
// decodes every point (x, y, z, classification), counts classes, optionally keeps only points in
// --bbox (EPSG:3301 easting/northing) and writes them as uncompressed LAS 1.4 (--out).
// laz-perf LASZip needs the whole file in WASM memory (a 330 MB madal tile -> ~350 MB heap). The file is
// read straight into the WASM heap, so it is held in memory once, not twice.

import { open, writeFile } from 'node:fs/promises';
import { createLazPerf } from 'laz-perf';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const bboxArg = opt('--bbox');
const outPath = opt('--out');
const file = args[0];
if (!file) {
  console.error('usage: node read-laz.mjs FILE.laz [--bbox minE,minN,maxE,maxN] [--out crop.las]');
  process.exit(2);
}
const bbox = bboxArg ? bboxArg.split(',').map(Number) : null;

// ---------- LAS header (LAS 1.2–1.4, little endian) ----------
function parseHeader(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.toString('latin1', 0, 4) !== 'LASF') throw new Error('not a LAS/LAZ file');
  const h = {
    versionMajor: dv.getUint8(24),
    versionMinor: dv.getUint8(25),
    systemId: buf.toString('latin1', 26, 58).replace(/\0.*$/s, ''),
    software: buf.toString('latin1', 58, 90).replace(/\0.*$/s, ''),
    creationDayOfYear: dv.getUint16(90, true),
    creationYear: dv.getUint16(92, true),
    headerSize: dv.getUint16(94, true),
    pointDataOffset: dv.getUint32(96, true),
    vlrCount: dv.getUint32(100, true),
    pointFormatRaw: dv.getUint8(104),
    pointRecordLength: dv.getUint16(105, true),
    legacyPointCount: dv.getUint32(107, true),
    scale: [dv.getFloat64(131, true), dv.getFloat64(139, true), dv.getFloat64(147, true)],
    offset: [dv.getFloat64(155, true), dv.getFloat64(163, true), dv.getFloat64(171, true)],
    max: [dv.getFloat64(179, true), dv.getFloat64(195, true), dv.getFloat64(211, true)],
    min: [dv.getFloat64(187, true), dv.getFloat64(203, true), dv.getFloat64(219, true)],
  };
  h.compressed = (h.pointFormatRaw & 0xc0) !== 0;
  h.pointFormat = h.pointFormatRaw & 0x3f;
  h.pointCount = h.legacyPointCount;
  if (h.versionMinor >= 4 && h.headerSize >= 375) {
    h.evlrOffset = Number(dv.getBigUint64(235, true));
    h.evlrCount = dv.getUint32(243, true);
    h.pointCount = Number(dv.getBigUint64(247, true));
  }
  // VLRs
  h.vlrs = [];
  let p = h.headerSize;
  for (let i = 0; i < h.vlrCount; i++) {
    const userId = buf.toString('latin1', p + 2, p + 18).replace(/\0.*$/s, '');
    const recordId = dv.getUint16(p + 18, true);
    const len = dv.getUint16(p + 20, true);
    const description = buf.toString('latin1', p + 22, p + 54).replace(/\0.*$/s, '');
    h.vlrs.push({ userId, recordId, len, description, dataOffset: p + 54 });
    p += 54 + len;
  }
  const lz = h.vlrs.find((v) => v.userId === 'laszip encoded' && v.recordId === 22204);
  if (lz) {
    const o = lz.dataOffset;
    h.laszip = {
      compressor: dv.getUint16(o, true), // 2 = pointwise chunked, 3 = layered chunked (LAS 1.4 PDRF 6–10)
      version: `${dv.getUint8(o + 4)}.${dv.getUint8(o + 5)}r${dv.getUint16(o + 6, true)}`,
      chunkSize: dv.getUint32(o + 12, true),
    };
  }
  const wkt = h.vlrs.find((v) => v.userId === 'LASF_Projection' && v.recordId === 2112);
  if (wkt) h.crsWkt = buf.toString('utf8', wkt.dataOffset, wkt.dataOffset + wkt.len).replace(/\0+$/, '');
  return h;
}

// ---------- point record decoding (only the fields we need) ----------
// Byte offsets inside one point record: X, Y, Z int32 at 0/4/8; classification at 16 for PDRF 6–10
// (LAS 1.4), low 5 bits of byte 15 for PDRF 0–5.
const classOffset = (pointFormat) => (pointFormat >= 6 ? 16 : 15);
const classMask = (pointFormat) => (pointFormat >= 6 ? 0xff : 0x1f);

// ---------- uncompressed LAS 1.4 writer for the crop ----------
function writeLas(h, headerBuf, records, count, stats) {
  const hs = h.headerSize;
  // keep the CRS VLRs, drop the laszip VLR
  const keep = h.vlrs.filter((v) => !(v.userId === 'laszip encoded'));
  const vlrBytes = keep.map((v) => headerBuf.subarray(v.dataOffset - 54, v.dataOffset + v.len));
  const vlrLen = vlrBytes.reduce((a, b) => a + b.length, 0);
  const out = Buffer.alloc(hs + vlrLen + records.length);
  headerBuf.copy(out, 0, 0, hs);
  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  dv.setUint32(96, hs + vlrLen, true);
  dv.setUint32(100, keep.length, true);
  dv.setUint8(104, h.pointFormat); // clear compression bits
  dv.setUint32(107, h.pointFormat < 6 ? count : 0, true);
  const [sx, sy, sz] = h.scale;
  const [ox, oy, oz] = h.offset;
  dv.setFloat64(179, stats.max[0] * sx + ox, true);
  dv.setFloat64(187, stats.min[0] * sx + ox, true);
  dv.setFloat64(195, stats.max[1] * sy + oy, true);
  dv.setFloat64(203, stats.min[1] * sy + oy, true);
  dv.setFloat64(211, stats.max[2] * sz + oz, true);
  dv.setFloat64(219, stats.min[2] * sz + oz, true);
  if (h.versionMinor >= 4 && hs >= 375) {
    dv.setBigUint64(235, 0n, true);
    dv.setUint32(243, 0, true);
    dv.setBigUint64(247, BigInt(count), true);
    for (let i = 0; i < 15; i++) dv.setBigUint64(255 + i * 8, 0n, true);
  }
  let p = hs;
  for (const b of vlrBytes) {
    b.copy(out, p);
    p += b.length;
  }
  records.copy(out, p);
  return out;
}

// ---------- decoding ----------
const LazPerf = await createLazPerf();

// Reads the header (up to the point data) into a small buffer and the whole file into the WASM heap.
async function loadFile(path) {
  const fh = await open(path, 'r');
  try {
    const size = (await fh.stat()).size;
    const head = Buffer.alloc(Math.min(size, 4096));
    await fh.read(head, 0, head.length, 0);
    const pointDataOffset = head.readUInt32LE(96);
    const headerBuf = Buffer.alloc(pointDataOffset);
    await fh.read(headerBuf, 0, pointDataOffset, 0);
    const filePtr = LazPerf._malloc(size);
    if (!filePtr) throw new Error(`cannot allocate ${size} bytes in WASM memory`);
    // view into the heap; valid as long as the heap does not grow (no allocations until read completes)
    const target = Buffer.from(LazPerf.HEAPU8.buffer, filePtr, size);
    for (let off = 0; off < size; ) {
      const { bytesRead } = await fh.read(target, off, Math.min(64 * 2 ** 20, size - off), off);
      if (!bytesRead) throw new Error('unexpected end of file');
      off += bytesRead;
    }
    return { headerBuf, filePtr, size };
  } finally {
    await fh.close();
  }
}

function* pointsWholeFile(filePtr, size, h) {
  const laszip = new LazPerf.LASZip();
  laszip.open(filePtr, size);
  const len = laszip.getPointLength();
  if (laszip.getPointFormat() !== h.pointFormat || len !== h.pointRecordLength)
    throw new Error(`laz-perf format mismatch: ${laszip.getPointFormat()}/${len}`);
  const ptr = LazPerf._malloc(len);
  try {
    for (let i = 0, n = laszip.getCount(); i < n; i++) {
      laszip.getPoint(ptr);
      yield ptr; // valid until the next getPoint
    }
  } finally {
    LazPerf._free(ptr);
    LazPerf._free(filePtr);
    laszip.delete();
  }
}

const t0 = performance.now();
const { headerBuf, filePtr, size } = await loadFile(file);
const h = parseHeader(headerBuf);
const source = pointsWholeFile(filePtr, size, h);
const tRead = performance.now();

const [sx, sy, sz] = h.scale;
const [ox, oy, oz] = h.offset;
// bbox in integer coordinates, so the per-point test needs no float math
const ib = bbox && [
  Math.ceil((bbox[0] - ox) / sx),
  Math.ceil((bbox[1] - oy) / sy),
  Math.floor((bbox[2] - ox) / sx),
  Math.floor((bbox[3] - oy) / sy),
];
const cOff = classOffset(h.pointFormat);
const cMask = classMask(h.pointFormat);
const classes = new Float64Array(256);
const cropClasses = new Float64Array(256);
const len = h.pointRecordLength;
const kept = [];
let keptCount = 0;
const stats = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
let n = 0;
let sample;
let heap = null;
for (const ptr of source) {
  // one DataView over the WASM heap (recreated only if the heap grew)
  if (!heap || heap.buffer !== LazPerf.HEAPU8.buffer) heap = new DataView(LazPerf.HEAPU8.buffer);
  const xi = heap.getInt32(ptr, true);
  const yi = heap.getInt32(ptr + 4, true);
  const cls = heap.getUint8(ptr + cOff) & cMask;
  classes[cls]++;
  if (n === 0) sample = { x: xi * sx + ox, y: yi * sy + oy, z: heap.getInt32(ptr + 8, true) * sz + oz, cls };
  n++;
  if (ib && xi >= ib[0] && xi <= ib[2] && yi >= ib[1] && yi <= ib[3]) {
    const zi = heap.getInt32(ptr + 8, true);
    cropClasses[cls]++;
    if (outPath) kept.push(Buffer.from(LazPerf.HEAPU8.slice(ptr, ptr + len)));
    keptCount++;
    const c = [xi, yi, zi];
    for (let k = 0; k < 3; k++) {
      if (c[k] < stats.min[k]) stats.min[k] = c[k];
      if (c[k] > stats.max[k]) stats.max[k] = c[k];
    }
  }
}
const tDecode = performance.now();

const sortObj = (counts) => Object.fromEntries([...counts.entries()].filter(([, c]) => c > 0));
const report = {
  file,
  version: `${h.versionMajor}.${h.versionMinor}`,
  software: h.software,
  systemId: h.systemId,
  created: `${h.creationYear}-day${h.creationDayOfYear}`,
  pointFormat: h.pointFormat,
  compressed: h.compressed,
  pointRecordLength: h.pointRecordLength,
  pointCount: h.pointCount,
  decodedPoints: n,
  scale: h.scale,
  offset: h.offset,
  bbox: { min: h.min, max: h.max },
  laszip: h.laszip,
  crs: h.crsWkt ? h.crsWkt.slice(0, 60) + '…' : h.vlrs.map((v) => `${v.userId}/${v.recordId}`).join(', '),
  firstPoint: sample,
  classes: sortObj(classes),
  timingMs: { readFile: Math.round(tRead - t0), decode: Math.round(tDecode - tRead) },
  pointsPerSecond: Math.round(n / ((tDecode - tRead) / 1000)),
  heapMB: Math.round(LazPerf.HEAPU8.byteLength / 2 ** 20),
  rssMB: Math.round(process.memoryUsage().rss / 2 ** 20),
};
if (bbox) {
  report.crop = { bbox, points: keptCount, classes: sortObj(cropClasses) };
  if (outPath && keptCount) {
    const out = writeLas(h, headerBuf, Buffer.concat(kept), keptCount, stats);
    await writeFile(outPath, out);
    report.crop.written = { path: outPath, bytes: out.length };
  }
}
console.log(JSON.stringify(report, null, 1));
