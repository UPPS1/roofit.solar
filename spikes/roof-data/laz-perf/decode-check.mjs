// BE-0.5: decode check for laz-perf (npm i laz-perf in a scratch dir). Usage: node decode-check.mjs <file.laz>
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createLazPerf } = require('laz-perf');
const buf = fs.readFileSync(process.argv[2]);
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
const fmt = dv.getUint8(104) & 0x3f, recLen = dv.getUint16(105, true);
const offPts = dv.getUint32(96, true);
const n = Number(dv.getBigUint64(247, true));
const scale=[dv.getFloat64(131,true),dv.getFloat64(139,true),dv.getFloat64(147,true)];
const off=[dv.getFloat64(155,true),dv.getFloat64(163,true),dv.getFloat64(171,true)];
console.log({ fmt, recLen, n, offPts });
const L = await createLazPerf();
const t0=performance.now();
const ptr = L._malloc(buf.length); L.HEAPU8.set(buf, ptr);
const dec = new L.LASZip(); dec.open(ptr, buf.length);
const cnt = dec.getCount(); const len = dec.getPointLength(); const fm = dec.getPointFormat();
console.log({cnt,len,fm});
const out = L._malloc(len); const cls={}; let zmin=1e9,zmax=-1e9;
for (let i=0;i<cnt;i++){ dec.getPoint(out); const v=new DataView(L.HEAPU8.buffer,out,len);
 const z=v.getInt32(8,true)*scale[2]+off[2]; zmin=Math.min(zmin,z); zmax=Math.max(zmax,z);
 const c=v.getUint8(16); cls[c]=(cls[c]||0)+1; }
console.log({cls,zmin,zmax,ms:Math.round(performance.now()-t0)});
