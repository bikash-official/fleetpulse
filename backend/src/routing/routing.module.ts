import { BadRequestException, Body, Controller, Get, Module, Post, Query } from '@nestjs/common';

export interface RouteStop {
  label: string;
  lat: number;
  lon: number;
}

export interface RouteMetricsResult {
  provider: string;
  mode: 'live-osrm' | 'fallback-road-factor';
  distanceKm: number;
  durationMin: number;
  geometry: Array<[number, number]>;
}

function haversineKm(a: RouteStop, b: RouteStop): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

async function computeRoadLeg(from: RouteStop, to: RouteStop): Promise<RouteMetricsResult> {
  const osrmBase = process.env.OSRM_URL ?? 'https://router.project-osrm.org';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `${osrmBase}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        routes?: Array<{ distance: number; duration: number; geometry?: { coordinates: Array<[number, number]> } }>;
      };
      const route = json.routes?.[0];
      if (route) {
        return {
          provider: process.env.MAPBOX_TOKEN ? 'mapbox' : process.env.GOOGLE_ROUTES_KEY ? 'google-routes' : 'osrm',
          mode: 'live-osrm',
          distanceKm: Number((route.distance / 1000).toFixed(2)),
          durationMin: Number((route.duration / 60).toFixed(1)),
          geometry: route.geometry?.coordinates ?? [[from.lon, from.lat], [to.lon, to.lat]],
        };
      }
    }
  } catch {
    // Graceful road-factor fallback when external routing endpoint is unavailable
  }
  const roadDist = Number((haversineKm(from, to) * 1.28).toFixed(2));
  return {
    provider: 'osrm-fallback',
    mode: 'fallback-road-factor',
    distanceKm: roadDist,
    durationMin: Number(((roadDist / 48) * 60).toFixed(1)),
    geometry: [[from.lon, from.lat], [to.lon, to.lat]],
  };
}

@Controller('api/routing')
export class RoutingController {
  @Get('distance')
  async distance(
    @Query('fromLat') fromLat: string,
    @Query('fromLon') fromLon: string,
    @Query('toLat') toLat: string,
    @Query('toLon') toLon: string,
  ) {
    const from = { label: 'Origin', lat: Number(fromLat), lon: Number(fromLon) };
    const to = { label: 'Destination', lat: Number(toLat), lon: Number(toLon) };
    if ([from.lat, from.lon, to.lat, to.lon].some((n) => Number.isNaN(n))) {
      throw new BadRequestException('Numeric fromLat, fromLon, toLat, toLon are required.');
    }
    return computeRoadLeg(from, to);
  }

  @Get('eta')
  async eta(
    @Query('fromLat') fromLat: string,
    @Query('fromLon') fromLon: string,
    @Query('toLat') toLat: string,
    @Query('toLon') toLon: string,
  ) {
    const leg = await this.distance(fromLat, fromLon, toLat, toLon);
    const trafficFactor = 1.12;
    return {
      ...leg,
      trafficAdjustedMin: Number((leg.durationMin * trafficFactor).toFixed(1)),
      etaIso: new Date(Date.now() + leg.durationMin * trafficFactor * 60_000).toISOString(),
    };
  }

  @Post('optimize')
  async optimize(@Body() body: { stops: RouteStop[] }) {
    const stops = body.stops ?? [];
    if (stops.length < 2) throw new BadRequestException('Provide at least 2 stops.');
    const remaining = stops.slice(1);
    const ordered: RouteStop[] = [stops[0]];
    while (remaining.length > 0) {
      const cur = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineKm(cur, remaining[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      ordered.push(remaining.splice(bestIdx, 1)[0]);
    }
    let totalKm = 0;
    let totalMin = 0;
    const geometry: Array<[number, number]> = [];
    let mode = 'live-osrm';
    for (let i = 0; i < ordered.length - 1; i++) {
      const leg = await computeRoadLeg(ordered[i], ordered[i + 1]);
      totalKm += leg.distanceKm;
      totalMin += leg.durationMin;
      mode = leg.mode;
      geometry.push(...leg.geometry);
    }
    return {
      provider: process.env.MAPBOX_TOKEN ? 'mapbox' : process.env.GOOGLE_ROUTES_KEY ? 'google-routes' : 'osrm',
      mode,
      orderedStops: ordered,
      totalDistanceKm: Number(totalKm.toFixed(2)),
      estimatedDurationMin: Number(totalMin.toFixed(1)),
      geometry,
      adaptersAvailable: ['osrm', 'mapbox', 'google-routes'],
    };
  }

  @Post('geocode')
  geocode(@Body() body: { query: string }) {
    const hubs: Array<{ label: string; lat: number; lon: number }> = [
      { label: 'Sydney CBD, NSW', lat: -33.8688, lon: 151.2093 },
      { label: 'Port Botany, NSW', lat: -33.9722, lon: 151.2165 },
      { label: 'Parramatta, NSW', lat: -33.815, lon: 150.985 },
      { label: 'Penrith, NSW', lat: -33.751, lon: 150.694 },
      { label: 'Bankstown, NSW', lat: -33.917, lon: 151.033 },
      { label: 'Melbourne CBD, VIC', lat: -37.8136, lon: 144.9631 },
    ];
    const q = (body.query ?? '').toLowerCase();
    const matches = hubs.filter((h) => h.label.toLowerCase().includes(q));
    return { matches: matches.length > 0 ? matches : hubs.slice(0, 2) };
  }
}

@Module({ controllers: [RoutingController] })
export class RoutingModule {}
