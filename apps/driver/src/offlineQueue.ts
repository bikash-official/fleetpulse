// Offline-first SQLite schema & mutation sync queue for FleetPulse Driver (remote AU areas)
// Pair with expo-sqlite (~15.0.0) in EAS/native builds.

export interface QueuedPosition {
  localId: string;
  lat: number;
  lon: number;
  speed: number;
  timestamp: number;
}

export interface QueuedMutation {
  id: string;
  kind: "DVIR" | "EPOD" | "ATTENDANCE" | "VIDEO_INCIDENT";
  payload: Record<string, unknown>;
  createdAt: string;
}

export const OFFLINE_SQLITE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS local_positions (localId TEXT PRIMARY KEY, lat REAL, lon REAL, speed REAL, timestamp INTEGER, synced INTEGER DEFAULT 0);`,
  `CREATE TABLE IF NOT EXISTS local_dvir (id TEXT PRIMARY KEY, vehicleId TEXT, status TEXT, payloadJson TEXT, updatedAt TEXT, synced INTEGER DEFAULT 0);`,
  `CREATE TABLE IF NOT EXISTS local_elog (id TEXT PRIMARY KEY, driverId TEXT, payloadJson TEXT, updatedAt TEXT, synced INTEGER DEFAULT 0);`,
  `CREATE TABLE IF NOT EXISTS mutation_queue (id TEXT PRIMARY KEY, kind TEXT, payloadJson TEXT, createdAt TEXT);`,
];

export class OfflineSyncQueue {
  private positions: QueuedPosition[] = [];
  private mutations: QueuedMutation[] = [];

  enqueuePosition(p: QueuedPosition) {
    this.positions.push(p);
  }

  enqueueMutation(m: QueuedMutation) {
    this.mutations.push(m);
  }

  getQueuedCount() {
    return { positions: this.positions.length, mutations: this.mutations.length };
  }

  async flush(ingestUrl: string, apiBaseUrl: string, token: string | null) {
    const sentPositions = this.positions.length;
    for (const p of this.positions) {
      await fetch(`${ingestUrl}/?id=offline&lat=${p.lat}&lon=${p.lon}&speed=${p.speed}&timestamp=${Math.floor(p.timestamp / 1000)}`).catch(() => undefined);
    }
    this.positions = [];

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const sentMutations = this.mutations.length;
    for (const m of this.mutations) {
      const target = m.kind === "DVIR" ? "/api/dvir" : m.kind === "ATTENDANCE" ? "/api/attendance/check-in" : "/api/video/webhook";
      await fetch(`${apiBaseUrl}${target}`, { method: "POST", headers, body: JSON.stringify(m.payload) }).catch(() => undefined);
    }
    this.mutations = [];
    return { sentPositions, sentMutations };
  }
}
