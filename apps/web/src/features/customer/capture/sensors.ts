'use client';

// FE-11.2: the phone's position and compass while the customer walks around the house (roadmap D2).
// Both are asked only after a tap (iOS needs a user gesture for the compass) and both are optional:
// without them the guide still works, the photos are then tagged by the spot (`sideSource: guide`).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceReading } from './side';

export type SensorStatus = 'off' | 'asking' | 'on' | 'denied' | 'unsupported';

type IosOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type IosOrientationStatic = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

/** The screen's rotation, so a phone held sideways still reports where the camera looks. */
function screenAngle(): number {
  if (typeof screen !== 'undefined' && screen.orientation) return screen.orientation.angle;
  return 0;
}

/**
 * Camera heading from an orientation event, 0 = north, clockwise. iOS gives the compass heading
 * directly; elsewhere `alpha` of an absolute event is counter-clockwise from north.
 */
export function headingFromEvent(e: IosOrientationEvent, angle = screenAngle()): number | null {
  let raw: number | null = null;
  if (typeof e.webkitCompassHeading === 'number') raw = e.webkitCompassHeading;
  else if (e.absolute && typeof e.alpha === 'number') raw = 360 - e.alpha;
  if (raw === null || !Number.isFinite(raw)) return null;
  return (((raw + angle) % 360) + 360) % 360;
}

/** Camera tilt: 0 = level, + = up. `beta` is 90 when the phone stands upright. */
export function pitchFromEvent(e: DeviceOrientationEvent): number | null {
  if (typeof e.beta !== 'number') return null;
  return Math.max(-90, Math.min(90, e.beta - 90));
}

export function useDeviceReading() {
  const [status, setStatus] = useState<SensorStatus>('off');
  const [reading, setReading] = useState<DeviceReading>({});
  const latest = useRef<DeviceReading>({});
  const cleanup = useRef<(() => void) | null>(null);

  const update = useCallback((patch: DeviceReading) => {
    latest.current = { ...latest.current, ...patch };
    setReading(latest.current);
  }, []);

  const enable = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const hasGeo = 'geolocation' in navigator;
    const Orientation = (window as { DeviceOrientationEvent?: IosOrientationStatic }).DeviceOrientationEvent;
    if (!hasGeo && !Orientation) {
      setStatus('unsupported');
      return;
    }
    setStatus('asking');
    let compassOk = false;
    if (Orientation) {
      try {
        compassOk = Orientation.requestPermission
          ? (await Orientation.requestPermission()) === 'granted'
          : true;
      } catch {
        compassOk = false;
      }
    }
    const stops: (() => void)[] = [];
    if (compassOk) {
      const onOrientation = (e: Event) => {
        const ev = e as IosOrientationEvent;
        const headingDeg = headingFromEvent(ev);
        const pitchDeg = pitchFromEvent(ev);
        update({
          ...(headingDeg !== null ? { headingDeg } : {}),
          ...(pitchDeg !== null ? { pitchDeg } : {}),
        });
      };
      // Chrome on Android: only the "absolute" event is relative to north
      const type =
        'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
      window.addEventListener(type, onOrientation);
      stops.push(() => window.removeEventListener(type, onOrientation));
    }
    let geoOk = false;
    if (hasGeo) {
      geoOk = await new Promise<boolean>((resolve) => {
        const id = navigator.geolocation.watchPosition(
          (p) => {
            update({ position: [p.coords.longitude, p.coords.latitude], accuracyM: p.coords.accuracy });
            resolve(true);
          },
          () => resolve(false),
          { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
        );
        stops.push(() => navigator.geolocation.clearWatch(id));
      });
    }
    cleanup.current = () => stops.forEach((s) => s());
    setStatus(compassOk || geoOk ? 'on' : 'denied');
  }, [update]);

  useEffect(() => () => cleanup.current?.(), []);

  /** The reading at this moment (state may lag one render behind). */
  const snapshot = useCallback((): DeviceReading => ({ ...latest.current }), []);

  return { status, reading, enable, snapshot };
}
