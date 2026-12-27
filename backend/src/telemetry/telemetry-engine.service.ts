// FleetPulse Telemetry Proxy — original NestJS code that communicates with an external GPS ingestion service via REST API.

import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  LocationPacketPayload,
  TelemetryDeviceDto,
  TelemetryPositionDto,
  EngineDevice,
  EnginePosition,
} from './telemetry.types.js';

const KNOTS_TO_KMH = 1.852;
const OTP_TTL_MS = 5 * 60_000;

interface StoredOtpChallenge {
  tenantId: string;
  vehicleId: string;
  commandType: string;
  codeHash: string;
  expiresAt: number;
  used: boolean;
}

@Injectable()
export class TelemetryEngineService {
  private readonly logger = new Logger(TelemetryEngineService.name);
  private readonly baseUrl: string;
  private readonly ingestUrl: string;
  private readonly authHeader: string | null;
  private readonly configured: boolean;
  private readonly otpChallenges = new Map<string, StoredOtpChallenge>();

  constructor(private readonly prisma: PrismaService) {
    this.baseUrl = (
      process.env.TELEMETRY_ENGINE_URL ?? 'http://localhost:8082'
    ).replace(/\/+$/, '');
    this.ingestUrl = (
      process.env.TELEMETRY_INGEST_URL ?? 'http://localhost:5055'
    ).replace(/\/+$/, '');

    const username = process.env.TELEMETRY_ENGINE_USER?.trim() ?? '';
    const password = process.env.TELEMETRY_ENGINE_PASSWORD?.trim() ?? '';
    if (username && password) {
      const encoded = Buffer.from(`${username}:${password}`, 'utf8').toString(
        'base64',
      );
      this.authHeader = `Basic ${encoded}`;
      this.configured = true;
    } else {
      this.authHeader = null;
      this.configured = false;
      this.logger.warn(
        'TELEMETRY_ENGINE_USER/PASSWORD not configured; upstream telemetry bridge calls are disabled until configured via environment variables.',
      );
    }
  }

  private maskTail(val?: string | null): string | null {
    if (!val || val === 'UNASSIGNED') return null;
    return val.length > 6 ? `••••${val.slice(-4)}` : '••••';
  }

  /**
   * Executes an authenticated REST request against the local GPS telemetry engine.
   * Upstream errors are sanitized so internal engine details are never leaked to end users.
   */
  private async requestEngine<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    if (!this.configured || !this.authHeader) {
      throw new BadGatewayException(
        'FleetPulse Telemetry Engine credentials are not configured.',
      );
    }
    const url = `${this.baseUrl}${path}`;
    const headers = new Headers(init.headers);
    headers.set('Authorization', this.authHeader);
    headers.set('Accept', 'application/json');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers,
        signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      this.logger.error(
        `Telemetry engine network failure on ${path}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadGatewayException(
        'FleetPulse Telemetry Engine is currently unreachable.',
      );
    }

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      this.logger.warn(
        `Telemetry engine returned HTTP ${response.status} on ${path}: ${errorBody.slice(0, 200)}`,
      );
      throw new BadGatewayException(
        `FleetPulse Telemetry Engine request failed with status ${response.status}.`,
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return (await response.json()) as T;
    }

    return undefined as T;
  }

  /**
   * Checks connectivity to the telemetry engine server endpoint.
   */
  /**
   * Executes a real non-cached health probe against the upstream telemetry engine.
   * Never reports CONNECTED solely from an unauthenticated /api/server HTTP 200.
   */
  async checkHealth(): Promise<{
    status:
      | 'CONNECTED'
      | 'AUTHENTICATION_REQUIRED'
      | 'CONFIGURATION_ERROR'
      | 'CONNECTION_FAILED'
      | 'DEGRADED'
      | 'DISABLED';
    online: boolean;
    configured: boolean;
    authReady: boolean;
    version: string | null;
    newServer: boolean | null;
    registrationEnabled: boolean | null;
    latencyMs: number | null;
    detail: string;
    checkedAt: string;
  }> {
    const checkedAt = new Date().toISOString();
    if (process.env.DISABLE_TELEMETRY_ENGINE === 'true') {
      return {
        status: 'DISABLED',
        online: false,
        configured: this.configured,
        authReady: false,
        version: null,
        newServer: null,
        registrationEnabled: null,
        latencyMs: null,
        detail: 'Upstream telemetry engine bridge disabled via DISABLE_TELEMETRY_ENGINE=true.',
        checkedAt,
      };
    }

    const t0 = performance.now();
    try {
      const response = await fetch(`${this.baseUrl}/api/server`, {
        headers: {
          ...(this.authHeader ? { Authorization: this.authHeader } : {}),
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(4000),
      });
      const latencyMs = Number((performance.now() - t0).toFixed(1));
      if (!response.ok) {
        return {
          status: 'DEGRADED',
          online: false,
          configured: this.configured,
          authReady: false,
          version: null,
          newServer: null,
          registrationEnabled: null,
          latencyMs,
          detail: `Upstream /api/server responded with HTTP ${response.status}.`,
          checkedAt,
        };
      }

      const meta = (await response.json().catch(() => ({}))) as {
        version?: string;
        newServer?: boolean;
        registration?: boolean;
      };

      if (!this.configured || !this.authHeader) {
        return {
          status: 'CONFIGURATION_ERROR',
          online: true,
          configured: false,
          authReady: false,
          version: meta.version ?? null,
          newServer: typeof meta.newServer === 'boolean' ? meta.newServer : null,
          registrationEnabled: typeof meta.registration === 'boolean' ? meta.registration : null,
          latencyMs,
          detail: 'Server reachable, but TELEMETRY_ENGINE_USER/PASSWORD are not configured.',
          checkedAt,
        };
      }

      try {
        const authCheck = await fetch(`${this.baseUrl}/api/devices`, {
          headers: {
            Authorization: this.authHeader,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(4000),
        });
        if (authCheck.ok) {
          return {
            status: 'CONNECTED',
            online: true,
            configured: true,
            authReady: true,
            version: meta.version ?? null,
            newServer: typeof meta.newServer === 'boolean' ? meta.newServer : null,
            registrationEnabled: typeof meta.registration === 'boolean' ? meta.registration : null,
            latencyMs,
            detail: 'Authenticated telemetry engine API verified.',
            checkedAt,
          };
        }
        if (authCheck.status === 401 || authCheck.status === 403) {
          return {
            status: 'AUTHENTICATION_REQUIRED',
            online: true,
            configured: true,
            authReady: false,
            version: meta.version ?? null,
            newServer: typeof meta.newServer === 'boolean' ? meta.newServer : null,
            registrationEnabled: typeof meta.registration === 'boolean' ? meta.registration : null,
            latencyMs,
            detail: meta.newServer
              ? 'Traccar server awaits first-admin initialization on :8082; /api/devices returned HTTP 401.'
              : `Upstream /api/devices rejected configured credentials (HTTP ${authCheck.status}).`,
            checkedAt,
          };
        }
        return {
          status: 'DEGRADED',
          online: true,
          configured: true,
          authReady: false,
          version: meta.version ?? null,
          newServer: typeof meta.newServer === 'boolean' ? meta.newServer : null,
          registrationEnabled: typeof meta.registration === 'boolean' ? meta.registration : null,
          latencyMs,
          detail: `Upstream /api/devices returned HTTP ${authCheck.status}.`,
          checkedAt,
        };
      } catch {
        return {
          status: 'DEGRADED',
          online: true,
          configured: true,
          authReady: false,
          version: meta.version ?? null,
          newServer: typeof meta.newServer === 'boolean' ? meta.newServer : null,
          registrationEnabled: typeof meta.registration === 'boolean' ? meta.registration : null,
          latencyMs,
          detail: 'Server /api/server reachable, but authenticated /api/devices probe failed.',
          checkedAt,
        };
      }
    } catch {
      return {
        status: 'CONNECTION_FAILED',
        online: false,
        configured: this.configured,
        authReady: false,
        version: null,
        newServer: null,
        registrationEnabled: null,
        latencyMs: null,
        detail: 'Unable to reach upstream telemetry engine server endpoint.',
        checkedAt,
      };
    }
  }

  /**
   * Fetches live devices from the telemetry engine, strictly scoped to the requesting tenant's
   * registered GpsDevice inventory in PostgreSQL.
   */
  async getLiveDevices(tenantId: string): Promise<TelemetryDeviceDto[]> {
    const tenantDevices = await this.prisma.gpsDevice.findMany({
      where: { tenantId },
      include: { vehicle: true },
      orderBy: { createdAt: 'asc' },
    });

    if (tenantDevices.length === 0) {
      return [];
    }

    const remoteDevices = await this.requestEngine<EngineDevice[]>(
      '/api/devices',
    );
    const remoteByUniqueId = new Map<string, EngineDevice>();
    const remoteById = new Map<number, EngineDevice>();

    for (const remote of remoteDevices) {
      remoteByUniqueId.set(remote.uniqueId, remote);
      remoteById.set(remote.id, remote);
    }

    return tenantDevices.map((local) => {
      const match =
        remoteByUniqueId.get(local.imei) ??
        (local.traccarDeviceId != null
          ? remoteById.get(local.traccarDeviceId)
          : undefined);

      return {
        deviceId: local.id,
        vehicleId: local.vehicleId,
        imei: local.imei,
        registrationNumber: local.vehicle?.registrationNumber ?? null,
        vehicleName: local.vehicle?.name ?? null,
        engineDeviceId: match?.id ?? local.traccarDeviceId ?? null,
        status: match?.status ?? (local.isOnline ? 'online' : 'offline'),
        lastUpdate:
          match?.lastUpdate ?? local.lastCommunicationAt?.toISOString() ?? null,
      };
    });
  }

  /**
   * Fetches live positions from the telemetry engine, filtering strictly to devices owned
   * by the requesting tenantId.
   */
  async getLivePositions(tenantId: string): Promise<TelemetryPositionDto[]> {
    const tenantDevices = await this.prisma.gpsDevice.findMany({
      where: { tenantId },
      include: { vehicle: true },
    });

    if (tenantDevices.length === 0) {
      return [];
    }

    const deviceByEngineId = new Map<number, (typeof tenantDevices)[number]>();
    for (const dev of tenantDevices) {
      if (dev.traccarDeviceId != null) {
        deviceByEngineId.set(dev.traccarDeviceId, dev);
      }
    }

    const remotePositions =
      await this.requestEngine<EnginePosition[]>('/api/positions');

    const scopedPositions: TelemetryPositionDto[] = [];
    for (const pos of remotePositions) {
      const localDevice = deviceByEngineId.get(pos.deviceId);
      if (!localDevice) {
        continue; // Enforce strict tenant isolation
      }

      scopedPositions.push({
        deviceId: localDevice.id,
        vehicleId: localDevice.vehicleId,
        imei: localDevice.imei,
        latitude: pos.latitude,
        longitude: pos.longitude,
        altitude: pos.altitude ?? 0,
        speedKmh: Number(((pos.speed ?? 0) * KNOTS_TO_KMH).toFixed(2)),
        course: pos.course ?? 0,
        ignition: Boolean(pos.attributes?.ignition),
        fixTime: pos.fixTime,
        source: 'live-engine',
      });
    }

    return scopedPositions;
  }

  /**
   * Fetches historical route points for a single device owned by tenantId over a time window.
   * Verifies device ownership in PostgreSQL before calling the upstream route report endpoint.
   */
  async getHistoricalRoute(
    tenantId: string,
    deviceIdentifier: string,
    fromIso: string,
    toIso: string,
  ): Promise<TelemetryPositionDto[]> {
    const fromDate = new Date(fromIso);
    const toDate = new Date(toIso);

    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new BadRequestException(
        'Valid ISO-8601 "from" and "to" query parameters are required.',
      );
    }
    if (fromDate > toDate) {
      throw new BadRequestException('"from" timestamp must precede "to".');
    }

    const numericId = Number(deviceIdentifier);
    const isInt4 =
      Number.isInteger(numericId) &&
      numericId > 0 &&
      numericId <= 2147483647;
    const localDevice = await this.prisma.gpsDevice.findFirst({
      where: {
        tenantId,
        OR: [
          { id: deviceIdentifier },
          { imei: deviceIdentifier },
          ...(isInt4 ? [{ traccarDeviceId: numericId }] : []),
        ],
      },
    });

    if (!localDevice) {
      throw new NotFoundException(
        'Device not found within the active tenant workspace.',
      );
    }

    if (localDevice.traccarDeviceId != null) {
      try {
        const params = new URLSearchParams({
          deviceId: String(localDevice.traccarDeviceId),
          from: fromDate.toISOString(),
          to: toDate.toISOString(),
        });
        const remoteRoute = await this.requestEngine<EnginePosition[]>(
          `/api/reports/route?${params.toString()}`,
        );

        if (Array.isArray(remoteRoute) && remoteRoute.length > 0) {
          return remoteRoute.map((pos) => ({
            deviceId: localDevice.id,
            vehicleId: localDevice.vehicleId,
            imei: localDevice.imei,
            latitude: pos.latitude,
            longitude: pos.longitude,
            altitude: pos.altitude ?? 0,
            speedKmh: Number(((pos.speed ?? 0) * KNOTS_TO_KMH).toFixed(2)),
            course: pos.course ?? 0,
            ignition: Boolean(pos.attributes?.ignition),
            fixTime: pos.fixTime,
            source: 'live-engine',
          }));
        }
      } catch (error) {
        this.logger.warn(
          `Falling back to PostgreSQL position history for device ${localDevice.imei}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    const dbPositions = await this.prisma.position.findMany({
      where: {
        tenantId,
        gpsDeviceId: localDevice.id,
        fixTime: {
          gte: fromDate,
          lte: toDate,
        },
      },
      orderBy: { fixTime: 'asc' },
    });

    return dbPositions.map((pos) => ({
      deviceId: localDevice.id,
      vehicleId: pos.vehicleId,
      imei: localDevice.imei,
      latitude: pos.latitude,
      longitude: pos.longitude,
      altitude: pos.altitude,
      speedKmh: pos.speedKmh,
      course: pos.course,
      ignition: pos.ignition,
      fixTime: pos.fixTime.toISOString(),
      source: 'database-cache',
    }));
  }

  /**
   * Ensures a device exists inside the local telemetry engine (used by MockDataService
   * and device provisioning flows). Returns null gracefully if engine auth is not yet initialized.
   */
  async ensureDevice(
    name: string,
    uniqueId: string,
  ): Promise<EngineDevice | null> {
    try {
      const existing = await this.requestEngine<EngineDevice[]>(
        `/api/devices?uniqueId=${encodeURIComponent(uniqueId)}`,
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return existing[0];
      }

      return await this.requestEngine<EngineDevice>('/api/devices', {
        method: 'POST',
        body: JSON.stringify({ name, uniqueId }),
      });
    } catch (error) {
      this.logger.warn(
        `Could not provision device ${uniqueId} in telemetry engine: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  /**
   * Pushes a simulated GPS packet into the telemetry engine via the FleetPulse Location Protocol
   * listener (default port 5055).
   */
  async injectLocationPacket(payload: LocationPacketPayload): Promise<boolean> {
    const speedKnots = payload.speedKmh / KNOTS_TO_KMH;
    const timestampSeconds = Math.floor(
      (payload.timestampMs ?? Date.now()) / 1000,
    );

    const params = new URLSearchParams({
      id: payload.uniqueId,
      lat: payload.latitude.toFixed(6),
      lon: payload.longitude.toFixed(6),
      speed: speedKnots.toFixed(2),
      bearing: payload.bearing.toFixed(1),
      altitude: String(payload.altitude ?? 25),
      timestamp: String(timestampSeconds),
      ignition: String(payload.ignition ?? payload.speedKmh > 0),
    });

    if (payload.batteryLevel !== undefined) {
      params.set('batt', String(payload.batteryLevel));
    }

    try {
      const response = await fetch(`${this.ingestUrl}/?${params.toString()}`, {
        method: 'POST',
        signal: AbortSignal.timeout(4000),
      });
      return response.ok;
    } catch (error) {
      this.logger.warn(
        `FleetPulse location packet ingestion failed for ${payload.uniqueId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  private hashOtp(code: string): string {
    return createHash('sha256').update(code.trim()).digest('hex');
  }

  private async resolveAuditUserId(tenantId: string, userId?: string | null): Promise<string | null> {
    if (!userId) return null;
    const found = await this.prisma.user.findFirst({ where: { id: userId, tenantId }, select: { id: true } });
    return found?.id ?? null;
  }

  /**
   * Issues a short-lived, single-use 6-digit OTP challenge bound to tenant, vehicle, and command.
   * Never pretends an SMS was delivered externally when SMS providers are unconfigured/mocked.
   */
  async issueCommandOtp(
    tenantId: string,
    vehicleId: string,
    commandType: string,
    requestedBy?: { userId?: string; email?: string },
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      include: { gpsDevice: true },
    });
    if (!vehicle) {
      throw new NotFoundException('Vehicle not found within the active tenant workspace.');
    }
    const cleanCmd = String(commandType ?? '').trim();
    if (!cleanCmd) throw new BadRequestException('commandType is required.');

    // Prune expired challenges
    const now = Date.now();
    for (const [k, v] of this.otpChallenges.entries()) {
      if (v.expiresAt <= now || v.used) this.otpChallenges.delete(k);
    }

    const challengeId = `otp_${randomBytes(12).toString('hex')}`;
    const code = String(randomInt(100000, 999999));
    this.otpChallenges.set(challengeId, {
      tenantId,
      vehicleId: vehicle.id,
      commandType: cleanCmd,
      codeHash: this.hashOtp(code),
      expiresAt: now + OTP_TTL_MS,
      used: false,
    });

    const auditUserId = await this.resolveAuditUserId(tenantId, requestedBy?.userId);
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: auditUserId,
        userEmail: requestedBy?.email ?? 'operator',
        action: 'COMMAND_OTP_ISSUED',
        entity: 'Vehicle',
        entityId: vehicle.id,
        meta: {
          challengeId,
          commandType: cleanCmd,
          deviceOnline: Boolean(vehicle.gpsDevice?.isOnline),
          speedKmh: vehicle.lastSpeedKmh,
        },
      },
    });

    const isProd = process.env.NODE_ENV === 'production';
    return {
      challengeId,
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      commandType: cleanCmd,
      expiresInSec: Math.round(OTP_TTL_MS / 1000),
      deviceOnline: Boolean(vehicle.gpsDevice?.isOnline),
      speedKmh: vehicle.lastSpeedKmh,
      movingWarning: cleanCmd === 'engineStop' && vehicle.lastSpeedKmh >= 5,
      deliveryMode: isProd ? 'EXTERNAL_SMS_REQUIRED' : 'LOCAL_CHALLENGE_DEV',
      ...(isProd ? {} : { devPreviewCode: code }),
      note: isProd
        ? 'External SMS OTP delivery is not active yet. Configure an authorized SMS provider before live production relay commands.'
        : 'Local verification code generated for non-production testing (SMS provider is mocked).',
    };
  }

  /**
   * Sends a remote telemetry command (e.g., engineStop, engineResume, positionSingle)
   * strictly scoped to a vehicle owned by tenantId, with safety & OTP checks.
   */
  async sendCommand(
    tenantId: string,
    vehicleId: string,
    commandType: string,
    notes?: string,
    requestedBy?: string,
    options?: {
      challengeId?: string;
      otpCode?: string;
      confirmMovingOverride?: boolean;
      userId?: string;
    },
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      include: { gpsDevice: true },
    });

    if (!vehicle) {
      throw new NotFoundException(
        'Vehicle not found within the active tenant workspace.',
      );
    }

    // Operational safety gate: block immobilization on moving vehicles unless explicitly overridden with reason
    if (
      commandType === 'engineStop' &&
      vehicle.lastSpeedKmh >= 5 &&
      !options?.confirmMovingOverride
    ) {
      throw new BadRequestException(
        `Safety block: ${vehicle.registrationNumber} last reported ${vehicle.lastSpeedKmh.toFixed(1)} km/h. Confirm emergency override with reason before submitting immobilization.`,
      );
    }

    // Single-use OTP verification when challenge supplied or REQUIRE_COMMAND_OTP=true
    const requireOtp =
      process.env.REQUIRE_COMMAND_OTP === 'true' &&
      (commandType === 'engineStop' || commandType === 'engineResume');
    let otpVerified = false;
    if (requireOtp || options?.challengeId) {
      if (!options?.challengeId || !options?.otpCode) {
        throw new BadRequestException('Valid OTP challengeId and 6-digit otpCode are required.');
      }
      const ch = this.otpChallenges.get(options.challengeId);
      if (
        !ch ||
        ch.used ||
        ch.expiresAt <= Date.now() ||
        ch.tenantId !== tenantId ||
        ch.vehicleId !== vehicle.id ||
        ch.commandType !== commandType
      ) {
        throw new BadRequestException('OTP challenge is invalid, expired, or already used.');
      }
      const expected = Buffer.from(ch.codeHash, 'hex');
      const actual = Buffer.from(this.hashOtp(options.otpCode), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new BadRequestException('Incorrect 6-digit OTP verification code.');
      }
      ch.used = true;
      this.otpChallenges.delete(options.challengeId);
      otpVerified = true;
    }

    const deviceOnline = Boolean(vehicle.gpsDevice?.isOnline);
    let engineDispatched = false;
    if (vehicle.gpsDevice?.traccarDeviceId != null && deviceOnline) {
      try {
        await this.requestEngine('/api/commands/send', {
          method: 'POST',
          body: JSON.stringify({
            deviceId: vehicle.gpsDevice.traccarDeviceId,
            type: commandType,
            attributes: notes ? { data: notes } : {},
          }),
        });
        engineDispatched = true;
      } catch (error) {
        this.logger.warn(
          `Telemetry engine command dispatch fell back to local state for ${vehicle.registrationNumber}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    // Never mutate vehicle.isImmobilized optimistically before verified hardware ACK.
    const status = engineDispatched ? 'DISPATCHED_PENDING_ACK' : 'QUEUED_LOCAL';
    const lifecycleStage = engineDispatched ? 'DELIVERED_TO_ENGINE' : 'ACCEPTED_LOCAL_QUEUE';
    const teltonikaPayload =
      commandType === 'engineStop'
        ? 'setdigout 1 (D002)'
        : commandType === 'engineResume'
          ? 'setdigout 0 (D002)'
          : commandType === 'unlockDoors' || commandType === 'DOOR_UNLOCK'
            ? 'setdigout 01 (E-Lock Unlock)'
            : commandType === 'DOOR_LOCK'
              ? 'setdigout 10 (E-Lock Lock)'
              : commandType === 'setInterval'
                ? `setparam 10050:${notes || '30'}`
              : commandType === 'positionSingle'
                ? 'ggps'
                : null;

    await this.prisma.commandLog.create({
      data: {
        tenantId,
        vehicleId: vehicle.id,
        gpsDeviceId: vehicle.gpsDevice?.id ?? null,
        commandType,
        notes: [notes, otpVerified ? 'OTP_VERIFIED' : null, !deviceOnline ? 'DEVICE_OFFLINE_AT_SUBMIT' : null, teltonikaPayload].filter(Boolean).join(' | ') || null,
        status,
        engineDispatched,
        sentBy: requestedBy ?? 'dev-operator@fleetpulse.local',
      },
    });

    const auditUserId = await this.resolveAuditUserId(tenantId, options?.userId);
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: auditUserId,
        userEmail: requestedBy ?? 'dev-operator@fleetpulse.local',
        action: 'SECURITY_COMMAND_SUBMITTED',
        entity: 'Vehicle',
        entityId: vehicle.id,
        meta: {
          commandType,
          status,
          lifecycleStage,
          engineDispatched,
          deviceOnline,
          otpVerified,
          executedConfirmed: false,
          movingOverride: Boolean(options?.confirmMovingOverride),
        },
      },
    });

    return {
      tenantId,
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      imei: this.maskTail(vehicle.gpsDevice?.imei),
      commandType,
      teltonikaPayload,
      deviceOnline,
      otpVerified,
      engineDispatched,
      status,
      lifecycleStage,
      executedConfirmed: false,
      sentAt: new Date().toISOString(),
    };
  }

  async listCommandLogs(tenantId: string) {
    const rows = await this.prisma.commandLog.findMany({
      where: { tenantId },
      include: {
        vehicle: { select: { registrationNumber: true, name: true, isImmobilized: true } },
        gpsDevice: { select: { imei: true, protocol: true, model: true } },
      },
      orderBy: { sentAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      ...r,
      gpsDevice: r.gpsDevice
        ? {
            imei: this.maskTail(r.gpsDevice.imei),
            imeiMasked: this.maskTail(r.gpsDevice.imei),
            protocol: r.gpsDevice.protocol,
            model: r.gpsDevice.model,
          }
        : null,
    }));
  }

  async getDeviceHealth(tenantId: string) {
    const devices = await this.prisma.gpsDevice.findMany({
      where: { tenantId },
      include: {
        vehicle: { select: { registrationNumber: true, name: true, branchName: true, status: true } },
        positions: { orderBy: { fixTime: 'desc' }, take: 1, select: { attributes: true, fixTime: true } },
        errorLogs: { orderBy: { at: 'desc' }, take: 1, select: { errorCode: true, description: true, at: true } },
        heartbeat: { select: { status: true, expectedIntervalSec: true, lastHeartbeatAt: true, missedHeartbeats: true } },
        simCards: { where: { deletedAt: null }, take: 1, select: { iccid: true, carrier: true, status: true, dataUsedMb: true, dataLimitMb: true } },
      },
      orderBy: [{ isFaulty: 'desc' }, { isOnline: 'asc' }, { imei: 'asc' }],
      take: 250,
    });

    const summary = {
      total: devices.length,
      online: devices.filter((d) => d.isOnline && !d.isFaulty).length,
      offline: devices.filter((d) => !d.isOnline && !d.isFaulty).length,
      faulty: devices.filter((d) => d.isFaulty).length,
    };

    return {
      tenantId,
      summary,
      devices: devices.map((d) => {
        const attrs = (d.positions[0]?.attributes ?? {}) as Record<string, unknown>;
        return {
          id: d.id,
          imei: this.maskTail(d.imei) ?? 'UNASSIGNED',
          imeiMasked: this.maskTail(d.imei),
          registrationNumber: d.vehicle?.registrationNumber ?? 'UNASSIGNED',
          vehicleName: d.vehicle?.name ?? 'Unpaired Hardware',
          branchName: d.vehicle?.branchName ?? '—',
          model: d.model ?? 'FP-PRO-4G',
          protocol: d.protocol,
          firmware: typeof attrs.firmware === 'string' ? attrs.firmware : null,
          signalStrength:
            attrs.rssi != null && (typeof attrs.rssi === 'number' || typeof attrs.rssi === 'string')
              ? `${Number(attrs.rssi)}%`
              : typeof attrs.signalStrength === 'string' || typeof attrs.signalStrength === 'number'
                ? String(attrs.signalStrength)
                : null,
          batteryPct:
            attrs.batteryLevel != null && Number.isFinite(Number(attrs.batteryLevel))
              ? Number(attrs.batteryLevel)
              : null,
          isOnline: d.isOnline,
          isFaulty: d.isFaulty,
          lastSeen: d.lastCommunicationAt?.toISOString() ?? null,
          heartbeatStatus: d.heartbeat?.status ?? (d.isOnline ? 'ONLINE' : d.lastCommunicationAt ? 'STALE' : 'NEVER_CONNECTED'),
          expectedIntervalSec: d.heartbeat?.expectedIntervalSec ?? 180,
          missedHeartbeats: d.heartbeat?.missedHeartbeats ?? 0,
          simStatus: d.simCards[0]?.status ?? 'UNASSIGNED',
          simCarrier: d.simCards[0]?.carrier ?? null,
          simIccid: this.maskTail(d.simCards[0]?.iccid),
          lastErrorCode: d.errorLogs[0]?.errorCode ?? null,
          lastErrorDesc: d.errorLogs[0]?.description ?? null,
        };
      }),
    };
  }
}
