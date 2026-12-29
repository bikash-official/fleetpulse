export interface TripReplayPoint {
  lat: number;
  lng: number;
  timestamp: string;
  speed: number;
  heading: number;
}

export type TripReplaySpeed = 1 | 2 | 4 | 8;

export const TRIP_REPLAY_SPEEDS: readonly TripReplaySpeed[] = [1, 2, 4, 8];

export function formatTripDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  if (mins > 0) return `${mins}m`;
  return `${remSec}s`;
}

function interpolateHeading(h0: number, h1: number, t: number): number {
  const delta = ((h1 - h0 + 540) % 360) - 180;
  return (((h0 + delta * t) % 360) + 360) % 360;
}

/**
 * Smoothly interpolates position, speed, and shortest-arc heading
 * between persisted GPS points for progress in [0, 1].
 */
export function interpolateTripPoint(
  points: TripReplayPoint[],
  progress: number,
): TripReplayPoint | null {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0];

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) return points[0];
  if (clamped >= 1) return points[points.length - 1];

  const startMs = new Date(points[0].timestamp).getTime();
  const endMs = new Date(points[points.length - 1].timestamp).getTime();
  const totalMs = endMs - startMs;

  if (!Number.isFinite(totalMs) || totalMs <= 0) {
    const scaled = clamped * (points.length - 1);
    const idx = Math.min(points.length - 2, Math.floor(scaled));
    const localT = scaled - idx;
    const p0 = points[idx];
    const p1 = points[idx + 1];
    return {
      lat: p0.lat + (p1.lat - p0.lat) * localT,
      lng: p0.lng + (p1.lng - p0.lng) * localT,
      timestamp: localT < 0.5 ? p0.timestamp : p1.timestamp,
      speed: Number((p0.speed + (p1.speed - p0.speed) * localT).toFixed(1)),
      heading: Number(interpolateHeading(p0.heading, p1.heading, localT).toFixed(1)),
    };
  }

  const targetMs = startMs + clamped * totalMs;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const t0 = new Date(p0.timestamp).getTime();
    const t1 = new Date(p1.timestamp).getTime();
    if (targetMs >= t0 && targetMs <= t1) {
      const span = t1 - t0;
      const localT = span > 0 ? (targetMs - t0) / span : 0;
      return {
        lat: p0.lat + (p1.lat - p0.lat) * localT,
        lng: p0.lng + (p1.lng - p0.lng) * localT,
        timestamp: new Date(targetMs).toISOString(),
        speed: Number((p0.speed + (p1.speed - p0.speed) * localT).toFixed(1)),
        heading: Number(interpolateHeading(p0.heading, p1.heading, localT).toFixed(1)),
      };
    }
  }

  return points[points.length - 1];
}

/**
 * Splits a trip track into blue (moving) and grey (stopped) LineString features
 * for MapLibre GL LineLayer rendering.
 */
export function buildTripSegmentsGeoJson(
  points: TripReplayPoint[],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  if (points.length < 2) return { type: "FeatureCollection", features };

  let currentMoving: boolean | null = null;
  let currentCoords: Array<[number, number]> = [];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const moving = p0.speed > 1 || p1.speed > 1;
    if (currentMoving === null) {
      currentMoving = moving;
      currentCoords = [
        [p0.lng, p0.lat],
        [p1.lng, p1.lat],
      ];
    } else if (currentMoving === moving) {
      currentCoords.push([p1.lng, p1.lat]);
    } else {
      features.push({
        type: "Feature",
        properties: { moving: currentMoving },
        geometry: { type: "LineString", coordinates: currentCoords },
      });
      currentMoving = moving;
      currentCoords = [
        [p0.lng, p0.lat],
        [p1.lng, p1.lat],
      ];
    }
  }

  if (currentMoving !== null && currentCoords.length >= 2) {
    features.push({
      type: "Feature",
      properties: { moving: currentMoving },
      geometry: { type: "LineString", coordinates: currentCoords },
    });
  }

  return { type: "FeatureCollection", features };
}
