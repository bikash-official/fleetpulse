import { haversineMeters } from './geofence-evaluator.js';

export interface TrackPoint {
  fixTime: Date;
  latitude: number;
  longitude: number;
  speedKmh: number;
  ignition?: boolean;
}

export interface DetectedTrip {
  startAt: string;
  endAt: string;
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  distanceKm: number;
  durationSec: number;
  movingSec: number;
  idleSec: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
}

/**
 * Pure position-history trip detector. Groups consecutive moving/idling segments
 * separated by >= stopThresholdSec stationary ignition-off gaps.
 */
export function detectTrips(
  points: TrackPoint[],
  stopThresholdSec = 300,
): { trips: DetectedTrip[]; totalStopSec: number } {
  if (points.length < 2) return { trips: [], totalStopSec: 0 };
  const sorted = [...points].sort((a, b) => a.fixTime.getTime() - b.fixTime.getTime());

  const trips: DetectedTrip[] = [];
  let totalStopSec = 0;
  let active: TrackPoint[] | null = null;
  let stopAccumSec = 0;

  const finalize = (seg: TrackPoint[]) => {
    if (seg.length < 2) return;
    let distM = 0;
    let movingSec = 0;
    let idleSec = 0;
    let maxSpeed = seg[0].speedKmh;
    for (let i = 1; i < seg.length; i++) {
      const prev = seg[i - 1];
      const cur = seg[i];
      const dt = Math.max(0, (cur.fixTime.getTime() - prev.fixTime.getTime()) / 1000);
      distM += haversineMeters(prev.latitude, prev.longitude, cur.latitude, cur.longitude);
      if (cur.speedKmh > 3) movingSec += dt;
      else if (cur.ignition) idleSec += dt;
      if (cur.speedKmh > maxSpeed) maxSpeed = cur.speedKmh;
    }
    if (distM < 100) return;
    const durationSec = Math.max(1, Math.round((seg[seg.length - 1].fixTime.getTime() - seg[0].fixTime.getTime()) / 1000));
    const distanceKm = Number((distM / 1000).toFixed(2));
    trips.push({
      startAt: seg[0].fixTime.toISOString(),
      endAt: seg[seg.length - 1].fixTime.toISOString(),
      startLat: seg[0].latitude,
      startLon: seg[0].longitude,
      endLat: seg[seg.length - 1].latitude,
      endLon: seg[seg.length - 1].longitude,
      distanceKm,
      durationSec,
      movingSec: Math.round(movingSec),
      idleSec: Math.round(idleSec),
      avgSpeedKmh: Number(((distanceKm / durationSec) * 3600).toFixed(1)),
      maxSpeedKmh: Number(maxSpeed.toFixed(1)),
    });
  };

  for (let i = 0; i < sorted.length; i++) {
    const pt = sorted[i];
    const dt = i > 0 ? Math.max(0, (pt.fixTime.getTime() - sorted[i - 1].fixTime.getTime()) / 1000) : 0;
    const isMoving = pt.speedKmh > 3 || pt.ignition === true;

    if (isMoving) {
      if (!active) active = [pt];
      else active.push(pt);
      stopAccumSec = 0;
    } else if (active) {
      stopAccumSec += dt;
      if (stopAccumSec >= stopThresholdSec) {
        finalize(active);
        active = null;
        totalStopSec += stopAccumSec;
      } else {
        active.push(pt);
      }
    } else {
      totalStopSec += dt;
    }
  }
  if (active) finalize(active);

  return { trips, totalStopSec: Math.round(totalStopSec) };
}
