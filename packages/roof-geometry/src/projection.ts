// Coordinate conversion between the API (GeoJSON WGS84 [lon, lat]) and the
// calculation system EPSG:3301 (L-EST97, metres). See roof-measurements.md §2.
import proj4 from 'proj4';
import type { Position, Vec2 } from './types';

/** EPSG:3301 Estonian Coordinate System of 1997 (Lambert conformal conic on GRS80). */
export const EPSG_3301 =
  '+proj=lcc +lat_1=59.33333333333334 +lat_2=58 +lat_0=57.51755393055556 +lon_0=24 ' +
  '+x_0=500000 +y_0=6375000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';

const WGS84 = 'EPSG:4326';
const converter = proj4(WGS84, EPSG_3301);

function assertFinite(values: readonly number[], what: string): void {
  for (const v of values) {
    if (!Number.isFinite(v))
      throw new RangeError(`${what} must be finite numbers, got [${values.join(', ')}]`);
  }
}

/** WGS84 `[lon, lat]` → EPSG:3301 `{ x: easting, y: northing }` in metres. */
export function toLocal(position: Position): Vec2 {
  const [lon, lat] = position;
  if (lon === undefined || lat === undefined) throw new RangeError('position must be [lon, lat]');
  assertFinite([lon, lat], 'position');
  const [x, y] = converter.forward([lon, lat]);
  return { x: x!, y: y! };
}

/** EPSG:3301 `{ x: easting, y: northing }` → WGS84 `[lon, lat]`. */
export function toWgs84(point: Vec2): Position {
  assertFinite([point.x, point.y], 'point');
  const [lon, lat] = converter.inverse([point.x, point.y]);
  return [lon!, lat!];
}
