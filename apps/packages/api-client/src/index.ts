export interface FleetVehicle {
  id: string;
  registrationNumber: string;
  name: string;
  status: "RUNNING" | "IDLE" | "STOPPED" | "INACTIVE" | "NO_DATA";
  speedKmh: number;
  latitude: number;
  longitude: number;
  isImmobilized: boolean;
  branchName: string;
}

export interface FleetAlert {
  id: string;
  type: string;
  priority: string;
  message: string;
  isAcknowledged: boolean;
  occurredAt: string;
}

export class FleetPulseClient {
  private token: string | null = null;

  constructor(private readonly baseUrl: string) {}

  setToken(token: string | null) {
    this.token = token;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  async login(email: string, password: string) {
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error(`Login failed (${res.status})`);
    const data = await res.json();
    this.token = data.accessToken;
    return data;
  }

  async getVehicles(): Promise<FleetVehicle[]> {
    const res = await fetch(`${this.baseUrl}/api/dashboard/vehicles`, { headers: this.headers() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : (data.vehicles ?? []);
  }

  async getAlerts(): Promise<FleetAlert[]> {
    const res = await fetch(`${this.baseUrl}/api/alerts`, { headers: this.headers() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  async ackAlert(alertId: string) {
    const res = await fetch(`${this.baseUrl}/api/alerts/${alertId}/ack`, {
      method: "POST",
      headers: this.headers(),
    });
    return res.json();
  }

  async sendCommand(vehicleId: string, commandType: "engineStop" | "engineResume" | "DOOR_LOCK" | "DOOR_UNLOCK" | "positionSingle", notes?: string) {
    const res = await fetch(`${this.baseUrl}/api/telemetry/commands`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ vehicleId, commandType, notes }),
    });
    return res.json();
  }

  async triggerSos(payload: { vehicleId?: string; latitude?: number; longitude?: number; note?: string }) {
    const res = await fetch(`${this.baseUrl}/api/sos`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(payload),
    });
    return res.json();
  }

  async rfidCheckIn(rfidId: string) {
    const res = await fetch(`${this.baseUrl}/api/attendance/check-in`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ rfidId, method: "RFID" }),
    });
    return res.json();
  }

  async getElogStatus() {
    const res = await fetch(`${this.baseUrl}/api/elog`, { headers: this.headers() });
    return res.json();
  }

  async approveUnlock(requestId: string) {
    const res = await fetch(`${this.baseUrl}/api/elog/unlock-requests/${requestId}/approve`, {
      method: "POST",
      headers: this.headers(),
    });
    return res.json();
  }
}
