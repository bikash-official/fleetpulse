import { describe, expect, it } from 'vitest';
import { evaluateGeofenceTransitions, isPointInsideGeofence, type GeofenceShape } from './geofence-evaluator.js';
import { detectTrips } from './trip-detector.js';

describe('Geofence evaluator & trip detector', () => {
  const circle: GeofenceShape = {
    id: 'depot-1',
    name: 'Sydney Depot',
    shape: 'CIRCLE',
    centerLat: -33.8688,
    centerLon: 151.2093,
    radiusM: 500,
  };
  const polygon: GeofenceShape = {
    id: 'port-1',
    name: 'Port Botany Box',
    shape: 'POLYGON',
    polygon: [
      [-33.98, 151.20],
      [-33.98, 151.23],
      [-33.96, 151.23],
      [-33.96, 151.20],
    ],
  };

  it('evaluates circle and polygon containment accurately', () => {
    expect(isPointInsideGeofence(-33.869, 151.2095, circle)).toBe(true);
    expect(isPointInsideGeofence(-33.9, 151.25, circle)).toBe(false);
    expect(isPointInsideGeofence(-33.97, 151.215, polygon)).toBe(true);
    expect(isPointInsideGeofence(-33.95, 151.215, polygon)).toBe(false);
  });

  it('suppresses duplicate ENTER/EXIT events across consecutive points', () => {
    const enter = evaluateGeofenceTransitions({
      lat: -33.8689,
      lon: 151.2093,
      fences: [circle],
      previousInsideIds: new Set(),
    });
    expect(enter.events).toEqual([{ geofenceId: 'depot-1', name: 'Sydney Depot', type: 'ENTER' }]);

    const stay = evaluateGeofenceTransitions({
      lat: -33.869,
      lon: 151.2094,
      fences: [circle],
      previousInsideIds: enter.insideIds,
    });
    expect(stay.events).toHaveLength(0);

    const exit = evaluateGeofenceTransitions({
      lat: -33.91,
      lon: 151.3,
      fences: [circle],
      previousInsideIds: stay.insideIds,
    });
    expect(exit.events).toEqual([{ geofenceId: 'depot-1', name: 'Sydney Depot', type: 'EXIT' }]);
  });

  it('splits position history into trips separated by >= stopThresholdSec stationary gap', () => {
    const t0 = Date.UTC(2026, 11, 20, 8, 0, 0);
    const pts = [
      { fixTime: new Date(t0), latitude: -33.8688, longitude: 151.2093, speedKmh: 40, ignition: true },
      { fixTime: new Date(t0 + 60_000), latitude: -33.875, longitude: 151.2093, speedKmh: 55, ignition: true },
      { fixTime: new Date(t0 + 120_000), latitude: -33.882, longitude: 151.2093, speedKmh: 0, ignition: true }, // idle
      { fixTime: new Date(t0 + 180_000), latitude: -33.882, longitude: 151.2093, speedKmh: 0, ignition: false },
      { fixTime: new Date(t0 + 600_000), latitude: -33.882, longitude: 151.2093, speedKmh: 0, ignition: false }, // 420s stop
      { fixTime: new Date(t0 + 660_000), latitude: -33.890, longitude: 151.2093, speedKmh: 60, ignition: true },
      { fixTime: new Date(t0 + 720_000), latitude: -33.899, longitude: 151.2093, speedKmh: 48, ignition: true },
    ];
    const result = detectTrips(pts, 300);
    expect(result.trips).toHaveLength(2);
    expect(result.trips[0].distanceKm).toBeGreaterThan(1);
    expect(result.trips[0].idleSec).toBeGreaterThanOrEqual(60);
    expect(result.trips[0].maxSpeedKmh).toBe(55);
    expect(result.trips[1].maxSpeedKmh).toBe(60);
    expect(result.totalStopSec).toBeGreaterThanOrEqual(420);
  });
});
