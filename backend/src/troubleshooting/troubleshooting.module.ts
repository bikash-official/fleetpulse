import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/jwt-auth.guard.js';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface DiagnosticFinding {
  category: string;
  severity: 'OK' | 'WARN' | 'CRITICAL';
  summary: string;
  recommendation: string;
}

const VALID_CATEGORIES = new Set([
  'DEVICE_OFFLINE',
  'NO_GPS',
  'WEAK_GPS',
  'NO_HEARTBEAT',
  'SIM_CONNECTIVITY',
  'LOW_SIGNAL',
  'INCORRECT_APN',
  'SERVER_CONFIG',
  'INCORRECT_PORT',
  'NO_TELEMETRY',
  'PROTOCOL_ERROR',
  'AUTH_FAILURE',
  'INVALID_PACKET',
  'DECODER_ERROR',
  'DUPLICATE_TELEMETRY',
  'DEVICE_CONFIG',
  'IGNITION_ISSUE',
  'FUEL_SENSOR_ISSUE',
  'BATTERY_ISSUE',
  'POWER_ISSUE',
  'TRANSMISSION_DELAY',
]);

@Injectable()
export class TroubleshootingService {
  constructor(private readonly prisma: PrismaService) {}

  private maskTail(val?: string | null): string | null {
    if (!val) return null;
    return val.length > 6 ? `••••${val.slice(-4)}` : '••••';
  }

  /**
   * Read-only diagnostic inspection of a tenant-scoped GPS device.
   * Never mutates device configuration or sends outbound commands.
   */
  async diagnose(
    tenantId: string,
    input: {
      identifier?: string;
      from?: string;
      to?: string;
      categories?: string[];
    },
  ) {
    const q = input.identifier?.trim();
    if (!q) {
      throw new BadRequestException('Provide an IMEI, SIM number, device ID, vehicle registration, or model.');
    }

    const to = input.to ? new Date(input.to) : new Date();
    const from = input.from ? new Date(input.from) : new Date(to.getTime() - 24 * 3_600_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw new BadRequestException('Invalid diagnostic time range.');
    }

    const device = await this.prisma.gpsDevice.findFirst({
      where: {
        tenantId,
        OR: [
          { id: q },
          { imei: { contains: q, mode: 'insensitive' } },
          { model: { contains: q, mode: 'insensitive' } },
          { vehicle: { registrationNumber: { contains: q, mode: 'insensitive' } } },
          { simCards: { some: { iccid: { contains: q, mode: 'insensitive' } } } },
          { simCards: { some: { phoneNumber: { contains: q, mode: 'insensitive' } } } },
        ],
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true, status: true, lastLatitude: true, lastLongitude: true } },
        heartbeat: true,
        simCards: { select: { id: true, iccid: true, phoneNumber: true, carrier: true, apn: true, status: true, dataUsedMb: true, dataLimitMb: true }, take: 1 },
      },
    });

    if (!device) {
      return {
        found: false,
        readOnly: true,
        identifier: q,
        range: { from: from.toISOString(), to: to.toISOString() },
        findings: [
          {
            category: 'DEVICE_CONFIG',
            severity: 'CRITICAL' as const,
            summary: `No device matching '${q}' exists in this tenant.`,
            recommendation: 'Verify the 15-digit IMEI, SIM ICCID, or vehicle plate, and register the device in /onboarding if missing.',
          },
        ],
      };
    }

    const [positionsCount, invalidGpsCount, errorLogs, outboxFailedCount] = await Promise.all([
      this.prisma.position.count({
        where: { tenantId, gpsDeviceId: device.id, fixTime: { gte: from, lte: to } },
      }),
      this.prisma.position.count({
        where: { tenantId, gpsDeviceId: device.id, fixTime: { gte: from, lte: to }, valid: false },
      }),
      this.prisma.deviceErrorLog.findMany({
        where: { tenantId, gpsDeviceId: device.id, at: { gte: from, lte: to } },
        orderBy: { at: 'desc' },
        take: 25,
      }),
      this.prisma.telemetryOutbox.count({
        where: { tenantId, status: 'FAILED', createdAt: { gte: from, lte: to } },
      }),
    ]);

    const sim = device.simCards[0] ?? null;
    const findings: DiagnosticFinding[] = [];

    if (!device.isOnline) {
      findings.push({
        category: 'DEVICE_OFFLINE',
        severity: 'CRITICAL',
        summary: 'Device is currently flagged OFFLINE.',
        recommendation: 'Confirm external power (10–90V DC), active SIM data session, carrier APN, and open TCP port on the gateway.',
      });
    } else {
      findings.push({
        category: 'DEVICE_OFFLINE',
        severity: 'OK',
        summary: 'Device connection flag is ONLINE.',
        recommendation: 'No connectivity action required.',
      });
    }

    if (positionsCount === 0) {
      findings.push({
        category: 'NO_TELEMETRY',
        severity: 'CRITICAL',
        summary: `Zero telemetry packets received between ${from.toISOString()} and ${to.toISOString()}.`,
        recommendation: 'Verify server host/port, protocol adapter match, and GSM LED blink state before bench capture.',
      });
    } else {
      findings.push({
        category: 'NO_TELEMETRY',
        severity: 'OK',
        summary: `${positionsCount} position packet(s) persisted in the selected range.`,
        recommendation: 'Review timestamps if expected reporting cadence is faster.',
      });
    }

    if (invalidGpsCount > 0) {
      findings.push({
        category: 'NO_GPS',
        severity: 'WARN',
        summary: `${invalidGpsCount} packet(s) had invalid GPS fix flags.`,
        recommendation: 'Check antenna placement/clear sky view and confirm the tracker is not in indoor sleep mode.',
      });
    }

    if (!sim) {
      findings.push({
        category: 'SIM_CONNECTIVITY',
        severity: 'WARN',
        summary: 'No SIM record linked to this device in FleetPulse.',
        recommendation: 'Link the active Nano SIM ICCID & APN in /sim-management to track carrier status and data usage.',
      });
    } else if (sim.status !== 'ACTIVE') {
      findings.push({
        category: 'SIM_CONNECTIVITY',
        severity: 'CRITICAL',
        summary: `Linked SIM status is ${sim.status}.`,
        recommendation: 'Reactivate or replace the SIM with the carrier before expecting live telemetry.',
      });
    } else if (!sim.apn) {
      findings.push({
        category: 'INCORRECT_APN',
        severity: 'WARN',
        summary: 'Linked SIM has no APN recorded.',
        recommendation: 'Record and verify carrier APN (e.g., telstra.iot / telstra.m2m / iot.1nce.net) in device configuration.',
      });
    }

    if (device.isFaulty || errorLogs.length > 0) {
      findings.push({
        category: 'PROTOCOL_ERROR',
        severity: device.isFaulty ? 'CRITICAL' : 'WARN',
        summary: `${errorLogs.length} device error log(s) found in range${device.isFaulty ? ' (device marked faulty)' : ''}.`,
        recommendation: 'Inspect protocol error codes, confirm firmware matches mapped decoder, and capture raw frames if recurring.',
      });
    }

    if (outboxFailedCount > 0) {
      findings.push({
        category: 'DECODER_ERROR',
        severity: 'WARN',
        summary: `${outboxFailedCount} tenant telemetry outbox event(s) are in FAILED/dead-letter state.`,
        recommendation: 'Check /gateway outbox stats and review BullMQ worker logs.',
      });
    }

    if (!device.heartbeat || !device.heartbeat.lastHeartbeatAt) {
      findings.push({
        category: 'NO_HEARTBEAT',
        severity: 'WARN',
        summary: 'No heartbeat timestamp recorded for this device.',
        recommendation: 'Confirm the device sends keepalive packets (e.g., GT06 0x13 or Teltonika Codec 8 ping) and check firewall idle timeout.',
      });
    } else if (device.heartbeat.missedHeartbeats >= 3) {
      findings.push({
        category: 'TRANSMISSION_DELAY',
        severity: 'CRITICAL',
        summary: `Device has missed ${device.heartbeat.missedHeartbeats} expected heartbeat interval(s) (${device.heartbeat.expectedIntervalSec}s cadence).`,
        recommendation: 'Check cellular signal, SIM data exhaustion, sleep profile, or APN routing stability.',
      });
    }

    const filterSet = new Set((input.categories ?? []).map((c) => c.toUpperCase()).filter((c) => VALID_CATEGORIES.has(c)));
    const filteredFindings = filterSet.size > 0
      ? findings.filter((f) => filterSet.has(f.category))
      : findings;

    return {
      found: true,
      readOnly: true,
      range: { from: from.toISOString(), to: to.toISOString() },
      device: {
        id: device.id,
        imeiMasked: this.maskTail(device.imei),
        model: device.model ?? 'UNKNOWN',
        protocol: device.protocol,
        isOnline: device.isOnline,
        isFaulty: device.isFaulty,
        lastCommunicationAt: device.lastCommunicationAt?.toISOString() ?? null,
        vehicle: device.vehicle,
      },
      heartbeat: device.heartbeat
        ? {
            lastHeartbeatAt: device.heartbeat.lastHeartbeatAt?.toISOString() ?? null,
            expectedIntervalSec: device.heartbeat.expectedIntervalSec,
            missedHeartbeats: device.heartbeat.missedHeartbeats,
            deviceProfile: device.heartbeat.deviceProfile,
          }
        : null,
      sim: sim
        ? {
            id: sim.id,
            carrier: sim.carrier,
            status: sim.status,
            apn: sim.apn,
            iccidMasked: this.maskTail(sim.iccid),
            dataUsedMb: sim.dataUsedMb,
            dataLimitMb: sim.dataLimitMb,
            dataPlanMb: sim.dataLimitMb,
          }
        : null,
      telemetryStats: {
        positionsCount,
        invalidGpsCount,
        errorLogsCount: errorLogs.length,
        outboxFailedCount,
      },
      recentErrors: errorLogs.map((e) => ({
        id: e.id,
        errorCode: e.errorCode,
        description: e.description,
        at: e.at.toISOString(),
      })),
      findings: filteredFindings.length > 0 ? filteredFindings : findings,
    };
  }

  /**
   * Read-only CSV diagnostic parser & validator (bounded to 1,000 rows).
   */
  analyzeCsv(csvContent: string, columnMap?: Record<string, string>) {
    if (!csvContent || !csvContent.trim()) {
      throw new BadRequestException('CSV content cannot be empty.');
    }
    if (csvContent.length > 512_000) {
      throw new BadRequestException('Diagnostic CSV exceeds the 512 KB size limit.');
    }
    const rawLines = csvContent
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (rawLines.length < 2) {
      throw new BadRequestException('CSV must contain a header row and at least one data row.');
    }
    if (rawLines.length - 1 > 1000) {
      throw new BadRequestException('Diagnostic CSV is limited to 1,000 data rows per upload.');
    }

    const splitRow = (line: string): string[] => {
      const out: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    };

    const headers = splitRow(rawLines[0]);
    const idxFor = (logicalKey: string, fallbacks: string[]): number => {
      const mapped = columnMap?.[logicalKey];
      if (mapped) {
        const i = headers.findIndex((h) => h.toLowerCase() === mapped.toLowerCase());
        if (i >= 0) return i;
      }
      for (const fb of fallbacks) {
        const i = headers.findIndex((h) => h.toLowerCase() === fb.toLowerCase());
        if (i >= 0) return i;
      }
      return -1;
    };

    const imeiIdx = idxFor('imei', ['imei', 'device_imei', 'deviceimei']);
    const tsIdx = idxFor('timestamp', ['timestamp', 'fixtime', 'fix_time', 'time', 'date']);
    const latIdx = idxFor('latitude', ['latitude', 'lat']);
    const lonIdx = idxFor('longitude', ['longitude', 'lon', 'lng']);
    const spdIdx = idxFor('speed', ['speed', 'speedkmh', 'speed_kmh']);
    const errIdx = idxFor('errorCode', ['errorcode', 'error_code', 'error', 'status']);

    const invalidRows: Array<{ line: number; reasons: string[] }> = [];
    const preview: Array<Record<string, string>> = [];
    let validCount = 0;
    const seenKeys = new Set<string>();
    let duplicateCount = 0;

    for (let r = 1; r < rawLines.length; r++) {
      const cols = splitRow(rawLines[r]);
      const reasons: string[] = [];
      if (cols.length !== headers.length) {
        reasons.push(`Expected ${headers.length} columns, got ${cols.length}.`);
      }
      const imei = imeiIdx >= 0 ? cols[imeiIdx] ?? '' : '';
      const ts = tsIdx >= 0 ? cols[tsIdx] ?? '' : '';
      const latRaw = latIdx >= 0 ? cols[latIdx] ?? '' : '';
      const lonRaw = lonIdx >= 0 ? cols[lonIdx] ?? '' : '';
      const spdRaw = spdIdx >= 0 ? cols[spdIdx] ?? '' : '';

      if (imeiIdx >= 0 && !/^\d{10,17}$/.test(imei)) {
        reasons.push(`Invalid IMEI format '${imei.slice(0, 20)}'.`);
      }
      if (tsIdx >= 0 && (!ts || Number.isNaN(new Date(ts).getTime()))) {
        reasons.push(`Invalid timestamp '${ts.slice(0, 30)}'.`);
      }
      if (latIdx >= 0) {
        const lat = Number(latRaw);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) reasons.push(`Invalid latitude '${latRaw}'.`);
      }
      if (lonIdx >= 0) {
        const lon = Number(lonRaw);
        if (!Number.isFinite(lon) || lon < -180 || lon > 180) reasons.push(`Invalid longitude '${lonRaw}'.`);
      }
      if (spdIdx >= 0 && spdRaw !== '') {
        const spd = Number(spdRaw);
        if (!Number.isFinite(spd) || spd < 0 || spd > 300) reasons.push(`Suspicious speed '${spdRaw}'.`);
      }

      if (imei && ts) {
        const key = `${imei}|${ts}`;
        if (seenKeys.has(key)) {
          duplicateCount += 1;
          reasons.push('Duplicate IMEI + timestamp entry.');
        } else {
          seenKeys.add(key);
        }
      }

      if (reasons.length > 0) invalidRows.push({ line: r + 1, reasons });
      else validCount += 1;

      if (preview.length < 20) {
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h] = cols[i] ?? '';
        });
        if (errIdx >= 0 && cols[errIdx]) obj._detectedError = cols[errIdx];
        preview.push(obj);
      }
    }

    return {
      headers,
      detectedMapping: {
        imei: imeiIdx >= 0 ? headers[imeiIdx] : null,
        timestamp: tsIdx >= 0 ? headers[tsIdx] : null,
        latitude: latIdx >= 0 ? headers[latIdx] : null,
        longitude: lonIdx >= 0 ? headers[lonIdx] : null,
        speed: spdIdx >= 0 ? headers[spdIdx] : null,
        errorCode: errIdx >= 0 ? headers[errIdx] : null,
      },
      totalRows: rawLines.length - 1,
      validRows: validCount,
      invalidRowsCount: invalidRows.length,
      duplicateRows: duplicateCount,
      invalidRows: invalidRows.slice(0, 100),
      preview,
    };
  }
}

@Roles('SUPER_ADMIN', 'RESELLER')
@Controller('api/troubleshooting')
export class TroubleshootingController {
  constructor(private readonly service: TroubleshootingService) {}

  @Get('categories')
  categories() {
    return Array.from(VALID_CATEGORIES);
  }

  @HttpCode(200)
  @Post('diagnose')
  diagnose(
    @TenantId() tenantId: string,
    @Body()
    body: {
      identifier?: string;
      from?: string;
      to?: string;
      categories?: string[];
    },
  ) {
    return this.service.diagnose(tenantId, body ?? {});
  }

  @HttpCode(200)
  @Post('csv-analyze')
  analyzeCsv(
    @Body() body: { csvContent?: string; columnMap?: Record<string, string> },
  ) {
    return this.service.analyzeCsv(body?.csvContent ?? '', body?.columnMap);
  }

  @Get('devices')
  async searchDevices(
    @TenantId() tenantId: string,
    @Query('q') q?: string,
  ) {
    return this.service.diagnose(tenantId, { identifier: q ?? '' });
  }
}

@Module({
  controllers: [TroubleshootingController],
  providers: [TroubleshootingService],
  exports: [TroubleshootingService],
})
export class TroubleshootingModule {}
