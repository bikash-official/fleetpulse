export interface GeofenceShape {
  id: string;
  name: string;
  shape: 'CIRCLE' | 'POLYGON';
  centerLat?: number;
  centerLon?: number;
  radiusM?: number;
  polygon?: Array<[number, number]>; // [lat, lon]
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isPointInsideGeofence(lat: number, lon: number, fence: GeofenceShape): boolean {
  if (fence.shape === 'CIRCLE') {
    if (fence.centerLat === undefined || fence.centerLon === undefined || !fence.radiusM) return false;
    return haversineMeters(lat, lon, fence.centerLat, fence.centerLon) <= fence.radiusM;
  }
  const poly = fence.polygon ?? [];
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Evaluates ENTER/EXIT transitions with duplicate suppression (only fires on state change).
 */
export function evaluateGeofenceTransitions(params: {
  lat: number;
  lon: number;
  fences: GeofenceShape[];
  previousInsideIds: Set<string>;
}): { insideIds: Set<string>; events: Array<{ geofenceId: string; name: string; type: 'ENTER' | 'EXIT' }> } {
  const insideIds = new Set<string>();
  const events: Array<{ geofenceId: string; name: string; type: 'ENTER' | 'EXIT' }> = [];

  for (const fence of params.fences) {
    const nowInside = isPointInsideGeofence(params.lat, params.lon, fence);
    const wasInside = params.previousInsideIds.has(fence.id);
    if (nowInside) insideIds.add(fence.id);
    if (nowInside && !wasInside) {
      events.push({ geofenceId: fence.id, name: fence.name, type: 'ENTER' });
    } else if (!nowInside && wasInside) {
      events.push({ geofenceId: fence.id, name: fence.name, type: 'EXIT' });
    }
  }
  return { insideIds, events };
}
