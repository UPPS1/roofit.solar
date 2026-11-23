// AI-1.2: the stored house crops of a request's oblique photos, with one note each for the roof
// refiner. Public data (Maa- ja Ruumiamet); the notes carry no address or coordinates, only the date,
// the direction the camera looks and the scale.
import type { Db, DbConnection } from '../db';
import type { GroundCorners } from '../providers/oblique';
import type { PhotoStorage } from '../storage/photo-storage';
import { CROPS_PER_REQUEST, type StoredCrop, type StoredWall } from './find';

export type AgentObliquePhotos = {
  /** Fotoladu photo ids, in the order the agent sees them */
  sourceIds: string[];
  images: Buffer[];
  notes: string[];
};

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;

/** Ground width of the frame's near edge per pixel, in cm, at the crop's own scale. */
function cmPerPixel(corners: GroundCorners, widthPx: number, scale: number): number {
  const [a, b] = [corners.bottomLeft, corners.bottomRight];
  const [c, d] = [corners.topLeft, corners.topRight];
  const lat = (a[1] + c[1]) / 2;
  const mLon = 111_320 * Math.cos((lat * Math.PI) / 180);
  const len = (p: number[], q: number[]) => Math.hypot((p[0]! - q[0]!) * mLon, (p[1]! - q[1]!) * 111_320);
  return ((len(a, b) + len(c, d)) / 2 / widthPx / scale) * 100;
}

export function obliqueNote(row: {
  takenOn: string;
  flightAltitudeM: number;
  viewAzimuthDeg: number;
  widthPx: number;
  groundCorners: GroundCorners;
  crop: Pick<StoredCrop, 'scale'>;
  walls: Pick<StoredWall, 'warnings'>[];
}): string {
  const az = Math.round(row.viewAzimuthDeg) % 360;
  const facing = (az + 180) % 360;
  const cm = cmPerPixel(row.groundCorners, row.widthPx, row.crop.scale);
  const old = row.walls.some((w) => w.warnings.includes('OLDER_THAN_MODEL'));
  return (
    `taken ${row.takenOn} from about ${Math.round(row.flightAltitudeM / 10) * 10} m. The camera looks toward ${az}° (${compass(az)}), ` +
    `so roof slopes and walls facing about ${facing}° (${compass(facing)}) face the camera and the far side of the roof is hidden. ` +
    `About ${cm.toFixed(0)} cm per pixel near the house.` +
    (old ? ' Taken before the building model was made: the house may look different or be missing.' : '')
  );
}

/** The house crops, best first, at most `limit`. Missing files are skipped. */
export async function obliqueForAgent(
  db: Db | DbConnection,
  storage: PhotoStorage,
  requestId: string,
  limit = CROPS_PER_REQUEST,
): Promise<AgentObliquePhotos> {
  const rows = await db.obliquePhoto.findMany({ where: { requestId }, orderBy: { takenOn: 'desc' } });
  const withCrop = rows
    .flatMap((r) => {
      const crop = r.crop as StoredCrop | null;
      return crop && typeof crop.storageKey === 'string' ? [{ row: r, crop }] : [];
    })
    // the photo that is best for the most walls first
    .sort((a, b) => bestFor(b.row.walls) - bestFor(a.row.walls) || b.row.takenOn.localeCompare(a.row.takenOn))
    .slice(0, limit);
  const out: AgentObliquePhotos = { sourceIds: [], images: [], notes: [] };
  for (const { row, crop } of withCrop) {
    const image = await storage.get(crop.storageKey);
    if (image === null) continue;
    out.sourceIds.push(row.sourceId);
    out.images.push(image);
    out.notes.push(
      obliqueNote({
        ...row,
        groundCorners: row.groundCorners as unknown as GroundCorners,
        crop,
        walls: row.walls as unknown as StoredWall[],
      }),
    );
  }
  return out;
}

const bestFor = (walls: unknown) => (walls as StoredWall[]).filter((w) => w.rank === 0).length;
