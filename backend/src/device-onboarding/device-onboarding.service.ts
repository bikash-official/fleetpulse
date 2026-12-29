import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { resolve } from 'node:path';
import pdfmake from 'pdfmake';
import QRCode from 'qrcode';
import { maskImei, parseValidImei } from '../common/imei.js';
import { encryptSecret, maskIccid } from '../common/secret-box.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const AU_CARRIERS = [
  {
    code: 'TELSTRA_IOT',
    name: 'Telstra IoT',
    apn: 'telstra.m2m',
    username: '',
    password: '',
    smsCenter: '+61418706700',
    bands: 'LTE-M / NB-IoT / 4G B1,B3,B28',
    coverageNote: 'Widest regional & outback Australia coverage',
  },
  {
    code: 'OPTUS_IOT',
    name: 'Optus IoT',
    apn: 'yesinternet',
    username: '',
    password: '',
    smsCenter: '+61411990001',
    bands: 'LTE-M / 4G B1,B3,B28,B40',
    coverageNote: 'Strong metro & highway corridor redundancy',
  },
  {
    code: 'VODAFONE_IOT',
    name: 'Vodafone IoT',
    apn: 'live.vodafone.com',
    username: '',
    password: '',
    smsCenter: '+61415011501',
    bands: 'NB-IoT / 4G B1,B3,B5',
    coverageNote: 'Cost-effective metro Sydney/Melbourne fleets',
  },
  {
    code: '1NCE',
    name: '1NCE',
    apn: 'iot.1nce.net',
    username: '',
    password: '',
    smsCenter: '',
    bands: 'Multi-IMSI 2G/3G/4G/LTE-M (170+ countries)',
    coverageNote: 'Global flat-rate 500MB/10yr roaming SIM (primary pilot SIM)',
  },
];

let pdfFontsReady = false;
function ensurePdfFonts() {
  if (pdfFontsReady) return;
  const fontsDir = resolve(import.meta.dirname, '../../node_modules/pdfmake/fonts/Roboto');
  pdfmake.addFonts({
    Roboto: {
      normal: resolve(fontsDir, 'Roboto-Regular.ttf'),
      bold: resolve(fontsDir, 'Roboto-Medium.ttf'),
      italics: resolve(fontsDir, 'Roboto-Italic.ttf'),
      bolditalics: resolve(fontsDir, 'Roboto-MediumItalic.ttf'),
    },
  });
  pdfFontsReady = true;
}

@Injectable()
export class DeviceOnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  listDeviceModels() {
    return this.prisma.gpsDeviceModel.findMany({ orderBy: [{ brand: 'asc' }, { model: 'asc' }] });
  }

  /** Stripped customer-safe projection: zero ports, zero protocols, zero engines, zero transports. */
  async listCustomerDeviceChoices() {
    const models = await this.prisma.gpsDeviceModel.findMany({
      select: {
        id: true,
        brand: true,
        model: true,
        cellular: true,
        auBand28: true,
        lifecycleStatus: true,
      },
      orderBy: [{ brand: 'asc' }, { model: 'asc' }],
    });
    return models.map((m) => {
      const cell = (m.cellular ?? '').toLowerCase();
      const friendlyHint =
        m.lifecycleStatus === 'END_OF_LIFE'
          ? 'Legacy 2G tracker (not recommended for AU)'
          : cell.includes('cat-m1') || cell.includes('nb')
            ? 'Low-power 4G IoT tracker'
            : cell.includes('4g') || cell.includes('lte') || cell.includes('cat-1')
              ? '4G vehicle GPS tracker'
              : 'GPS fleet tracker';
      return {
        id: m.id,
        brand: m.brand,
        model: m.model,
        friendlyLabel: `${m.brand} ${m.model} — ${friendlyHint}`,
        hasBand28: m.auBand28,
        lifecycleStatus: m.lifecycleStatus,
      };
    });
  }

  listCarriers() {
    return AU_CARRIERS;
  }

  async listDevices(
    tenantId: string,
    filters: { model?: string; status?: string; carrier?: string; search?: string },
  ) {
    const devices = await this.prisma.gpsDevice.findMany({
      where: {
        tenantId,
        ...(filters.model ? { model: { contains: filters.model, mode: 'insensitive' } } : {}),
        ...(filters.search
          ? {
              OR: [
                { imei: { contains: filters.search, mode: 'insensitive' } },
                { serialNumber: { contains: filters.search, mode: 'insensitive' } },
                { model: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        deviceModel: true,
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true, status: true } },
        simCards: { select: { id: true, iccid: true, carrier: true, apn: true, dataUsedMb: true, dataLimitMb: true, status: true } },
        installations: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, installedAt: true, scheduledAt: true } },
      },
      orderBy: [{ isOnline: 'desc' }, { updatedAt: 'desc' }],
      take: 500,
    });

    return devices
      .map((d) => {
        const activeSim = d.simCards[0] ?? null;
        const derivedStatus = d.isFaulty
          ? 'FAULTY'
          : d.isOnline
            ? 'ONLINE'
            : d.lastCommunicationAt
              ? 'OFFLINE'
              : 'INACTIVE';
        return {
          id: d.id,
          imei: d.imei,
          serialNumber: d.serialNumber,
          protocol: d.protocol,
          model: d.deviceModel ? `${d.deviceModel.brand} ${d.deviceModel.model}` : (d.model ?? 'Unknown'),
          modelId: d.modelId,
          defaultPort: d.deviceModel?.defaultPort ?? 5027,
          status: derivedStatus,
          isOnline: d.isOnline,
          isFaulty: d.isFaulty,
          lastCommunicationAt: d.lastCommunicationAt,
          vehicle: d.vehicle,
          sim: activeSim,
          latestInstallation: d.installations[0] ?? null,
        };
      })
      .filter((d) => {
        if (filters.status && d.status !== filters.status.toUpperCase()) return false;
        if (filters.carrier && d.sim?.carrier !== filters.carrier) return false;
        return true;
      });
  }

  async exportDevicesCsv(tenantId: string): Promise<string> {
    const rows = await this.listDevices(tenantId, {});
    const header = 'IMEI,SerialNumber,Model,Protocol,Port,SIM_ICCID,Carrier,Vehicle,Status,LastSeen';
    const body = rows.map((r) =>
      [
        r.imei,
        r.serialNumber ?? '',
        `"${r.model.replaceAll('"', '""')}"`,
        r.protocol,
        r.defaultPort,
        r.sim?.iccid ?? '',
        r.sim?.carrier ?? '',
        r.vehicle?.registrationNumber ?? '',
        r.status,
        r.lastCommunicationAt ? r.lastCommunicationAt.toISOString() : '',
      ].join(','),
    );
    return [header, ...body].join('\n');
  }

  async createDevice(
    tenantId: string,
    dto: {
      imei: string;
      serialNumber?: string;
      deviceName?: string;
      modelId?: string;
      model?: string;
      protocol?: string;
      simCardId?: string;
      vehicleId?: string;
      installationDate?: string;
      technicianId?: string;
      notes?: string;
      hasElock?: boolean;
    },
    actorEmail?: string,
  ) {
    const parsedImei = parseValidImei(dto.imei);
    if (!parsedImei.ok) {
      throw new BadRequestException(parsedImei.reason);
    }
    const cleanImei = parsedImei.imei;
    const existingAny = await this.prisma.gpsDevice.findMany({
      where: { imei: cleanImei },
      take: 2,
      select: { id: true, tenantId: true },
    });
    if (existingAny.length > 0) {
      throw new ConflictException(
        existingAny[0].tenantId === tenantId
          ? `A device with IMEI ${maskImei(cleanImei)} already exists in this workspace.`
          : `A device with IMEI ${maskImei(cleanImei)} is already registered on the platform.`,
      );
    }

    let modelRow = dto.modelId
      ? await this.prisma.gpsDeviceModel.findUnique({ where: { id: dto.modelId } })
      : null;
    if (!modelRow && dto.model) {
      modelRow = await this.prisma.gpsDeviceModel.findFirst({
        where: { model: { contains: dto.model.trim(), mode: 'insensitive' } },
      });
    }
    if (!modelRow) {
      throw new BadRequestException('A valid device model (modelId or model) from the device catalog is required.');
    }

    const parsedInstallDate = dto.installationDate ? new Date(dto.installationDate) : null;
    if (parsedInstallDate && Number.isNaN(parsedInstallDate.getTime())) {
      throw new BadRequestException('installationDate must be a valid ISO date.');
    }

    const device = await this.prisma.gpsDevice.create({
      data: {
        tenantId,
        imei: cleanImei,
        serialNumber: dto.serialNumber?.trim() || null,
        deviceName: dto.deviceName?.trim() || null,
        modelId: modelRow.id,
        model: `${modelRow.brand} ${modelRow.model}`,
        protocol: modelRow.protocol,
        installationDate: parsedInstallDate,
        technicianId: dto.technicianId?.trim() || null,
        notes: dto.notes?.trim() || null,
        hasElock: Boolean(dto.hasElock),
        isOnline: false,
      },
      include: { deviceModel: true },
    });

    if (dto.simCardId) {
      await this.assignSim(tenantId, device.id, dto.simCardId, actorEmail);
    }
    if (dto.vehicleId) {
      await this.assignVehicle(tenantId, device.id, dto.vehicleId, actorEmail);
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'ONBOARDING_DEVICE_CREATED',
        entity: 'GpsDevice',
        entityId: device.id,
        userEmail: actorEmail ?? 'system',
        meta: { imeiMasked: maskImei(cleanImei), model: device.model, protocol: device.protocol },
      },
    });
    await this.recordStep(tenantId, actorEmail ?? 'default', 'DEVICE_ADDED', {
      deviceId: device.id,
      imeiMasked: maskImei(cleanImei),
    });

    return { ...device, imeiMasked: maskImei(device.imei) };
  }

  async bulkImportDevices(
    tenantId: string,
    rows: Array<{ imei: string; model?: string; serialNumber?: string; iccid?: string; vehicleRegistration?: string }>,
    actorEmail?: string,
  ) {
    let created = 0;
    let skipped = 0;
    const errors: Array<{ row: number; imei: string; error: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const sim = r.iccid
          ? await this.prisma.simCard.findUnique({ where: { tenantId_iccid: { tenantId, iccid: r.iccid.trim() } } })
          : null;
        const veh = r.vehicleRegistration
          ? await this.prisma.vehicle.findFirst({ where: { tenantId, registrationNumber: r.vehicleRegistration.trim() } })
          : null;
        await this.createDevice(
          tenantId,
          { imei: r.imei, model: r.model, serialNumber: r.serialNumber, simCardId: sim?.id, vehicleId: veh?.id },
          actorEmail,
        );
        created++;
      } catch (err) {
        if (err instanceof ConflictException) skipped++;
        else errors.push({ row: i + 1, imei: String(r.imei), error: err instanceof Error ? err.message : 'Invalid row' });
      }
    }
    return { total: rows.length, created, skipped, errors };
  }

  async assignVehicle(
    tenantId: string,
    deviceId: string,
    vehicleId: string,
    actorEmail?: string,
    opts?: { reassign?: boolean },
  ) {
    const device = await this.prisma.gpsDevice.findFirst({ where: { id: deviceId, tenantId } });
    if (!device) throw new NotFoundException('GPS device not found.');
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const occupied = await this.prisma.gpsDevice.findFirst({
      where: { tenantId, vehicleId, id: { not: deviceId } },
    });
    if (occupied && !opts?.reassign) {
      throw new ConflictException(
        `Vehicle ${vehicle.registrationNumber} already has an active paired device (${maskImei(occupied.imei)}). Pass reassign=true to swap explicitly.`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (occupied) {
        await tx.gpsDevice.update({ where: { id: occupied.id }, data: { vehicleId: null } });
        await tx.auditLog.create({
          data: {
            tenantId,
            action: 'DEVICE_UNPAIRED',
            entity: 'GpsDevice',
            entityId: occupied.id,
            userEmail: actorEmail ?? 'system',
            meta: {
              vehicleId,
              registrationNumber: vehicle.registrationNumber,
              imeiMasked: maskImei(occupied.imei),
              reason: 'REASSIGNED',
              replacementDeviceId: deviceId,
            },
          },
        });
      }
      const next = await tx.gpsDevice.update({
        where: { id: deviceId },
        data: { vehicleId },
        include: { vehicle: { select: { id: true, registrationNumber: true, name: true } } },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: occupied ? 'DEVICE_PAIRED' : 'ONBOARDING_DEVICE_ASSIGNED_VEHICLE',
          entity: 'GpsDevice',
          entityId: deviceId,
          userEmail: actorEmail ?? 'system',
          meta: {
            vehicleId,
            registrationNumber: vehicle.registrationNumber,
            imeiMasked: maskImei(device.imei),
            reassignedFromDeviceId: occupied?.id ?? null,
          },
        },
      });
      return next;
    });
    return updated;
  }

  async assignSim(tenantId: string, deviceId: string, simCardId: string, actorEmail?: string) {
    const device = await this.prisma.gpsDevice.findFirst({ where: { id: deviceId, tenantId } });
    if (!device) throw new NotFoundException('GPS device not found.');
    const sim = await this.prisma.simCard.findFirst({ where: { id: simCardId, tenantId } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    if (sim.status !== 'ACTIVE') {
      throw new BadRequestException(`SIM card ${sim.iccid} is ${sim.status} and cannot be assigned.`);
    }

    await this.prisma.simCard.updateMany({
      where: { tenantId, assignedToDeviceId: deviceId },
      data: { assignedToDeviceId: null },
    });

    const updated = await this.prisma.simCard.update({
      where: { id: simCardId },
      data: { assignedToDeviceId: deviceId, activatedAt: sim.activatedAt ?? new Date() },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'ONBOARDING_DEVICE_ASSIGNED_SIM',
        entity: 'SimCard',
        entityId: simCardId,
        userEmail: actorEmail ?? 'system',
        meta: { deviceId, imeiMasked: maskImei(device.imei), iccidMasked: maskIccid(sim.iccid) },
      },
    });
    return updated;
  }

  async generateConfigCardPdf(
    tenantId: string,
    deviceId: string,
    opts?: {
      reportingIntervalSec?: number;
      apnOverride?: string;
      apnUser?: string;
      apnPassword?: string;
      supportContact?: string;
    },
  ): Promise<Buffer> {
    if (!deviceId) throw new BadRequestException('deviceId is required.');
    const device = await this.prisma.gpsDevice.findFirst({
      where: { id: deviceId, tenantId },
      include: {
        deviceModel: {
          include: {
            protocolFamily: {
              include: { endpoints: { where: { isActive: true } } },
            },
          },
        },
        vehicle: { select: { registrationNumber: true, name: true, branchName: true } },
        simCards: { where: { deletedAt: null }, take: 1 },
      },
    });
    if (!device) throw new NotFoundException('GPS device not found.');

    // Resolve protocol family + endpoint dynamically from IngestionEndpoint (fallback to canonical map)
    const rawProto = (device.protocol ?? device.deviceModel?.protocol ?? 'teltonika').toLowerCase();
    const family =
      device.deviceModel?.protocolFamily ??
      (typeof this.prisma.protocolFamily?.findFirst === 'function'
        ? await this.prisma.protocolFamily.findFirst({
            where: { OR: [{ code: rawProto }, { aliases: { has: rawProto } }] },
            include: { endpoints: { where: { isActive: true } } },
          })
        : null);
    const prodEp =
      family?.endpoints.find((e) => e.environment === 'PROD' && e.transport === family.defaultTransport) ??
      family?.endpoints.find((e) => e.environment === 'PROD');
    const canonicalProto = family?.code ?? (rawProto === 'concox' ? 'gt06' : rawProto === 'queclink' ? 'gl200' : rawProto);
    const transport = prodEp?.transport ?? family?.defaultTransport ?? (canonicalProto === 'calamp' ? 'UDP' : canonicalProto === 'osmand' ? 'HTTP' : 'TCP');
    const serverHost = process.env.PUBLIC_TELEMETRY_HOST?.trim() || prodEp?.host || 'gps.fleetpulse.com.au';
    const port =
      prodEp?.port ??
      family?.defaultPort ??
      device.deviceModel?.defaultPort ??
      (canonicalProto === 'gt06' ? 5023 : canonicalProto === 'jt808' ? 5015 : canonicalProto === 'calamp' ? 5082 : 5027);
    const sim = device.simCards[0];
    const apn = opts?.apnOverride?.trim() || sim?.apn || 'iot.1nce.net';
    const apnUser = opts?.apnUser?.trim() || sim?.apnUser || '—';
    const hasApnPassword = Boolean(opts?.apnPassword?.trim() || sim?.apnPassword);
    const apnPasswordDisplay = hasApnPassword ? '•••••••• (retrieve via authorized reveal)' : '—';
    const intervalSec = opts?.reportingIntervalSec ?? 30;
    const supportContact = opts?.supportContact?.trim() || 'support@fleetpulse.com.au';
    const carrier = sim?.carrier ?? '1NCE';
    const lifecycleStatus = device.deviceModel?.lifecycleStatus ?? null;
    const verificationNote = device.deviceModel?.verificationNote ?? null;
    const modelSms = Array.isArray(device.deviceModel?.smsTemplates)
      ? (device.deviceModel.smsTemplates as string[])
          .map((t) => t.replaceAll('<APN>', apn).replaceAll('<HOST>', serverHost).replaceAll('<PORT>', String(port)))
          .join('\n')
      : null;

    // NEVER embed raw APN passwords inside downloadable PDFs or QR payloads.
    const qrPayload = JSON.stringify({
      imei: device.imei,
      model: device.model ?? device.deviceModel?.model ?? 'FMB920',
      protocol: device.protocol,
      server: serverHost,
      port,
      apn,
      intervalSec,
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 140, margin: 1 });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: 'authorized-operator',
        action: 'INSTALL_CARD_PDF_GENERATED',
        entity: 'GpsDevice',
        entityId: device.id,
        meta: { imeiMasked: maskImei(device.imei), hasApnPassword, serverHost, port },
      },
    });

    const wiringRows: Array<{ wire: string; color: string; connectTo: string; note: string }> =
      Array.isArray(device.deviceModel?.wiringDiagram)
        ? (device.deviceModel.wiringDiagram as Array<{ wire: string; color: string; connectTo: string; note: string }>)
        : [
            { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 12V/24V fused (5A)', note: 'Permanent battery feed' },
            { wire: 'GND (-)', color: 'Black', connectTo: 'Chassis ground bolt', note: 'Clean bare metal' },
            { wire: 'DIN1 (IGN)', color: 'Yellow', connectTo: 'Switched ignition (ACC)', note: 'High when key ON' },
            { wire: 'DOUT1', color: 'Blue', connectTo: 'Relay coil (Immobilizer)', note: 'Optional safety cut' },
          ];

    ensurePdfFonts();
    const pdfDoc = pdfmake.createPdf({
      pageMargins: [36, 36, 36, 36],
      content: [
        {
          table: {
            widths: ['*', 110],
            body: [
              [
                {
                  stack: [
                    { text: 'FleetPulse — Device Installation Card', fontSize: 18, bold: true, color: '#0B1E3B' },
                    { text: 'Field Technician Configuration & Wiring Reference', fontSize: 10, color: '#475569', margin: [0, 3, 0, 0] },
                    { text: `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, fontSize: 8, color: '#64748b', margin: [0, 4, 0, 0] },
                  ],
                  border: [false, false, false, true],
                  borderColor: ['#0B1E3B', '#0B1E3B', '#0B1E3B', '#0B1E3B'],
                },
                { image: qrDataUrl, width: 95, alignment: 'right', border: [false, false, false, true], borderColor: ['#0B1E3B', '#0B1E3B', '#0B1E3B', '#0B1E3B'] },
              ],
            ],
          },
          margin: [0, 0, 0, 14],
        },
        { text: '1. Hardware & Connectivity', fontSize: 12, bold: true, color: '#0B1E3B', margin: [0, 0, 0, 6] },
        {
          table: {
            widths: [130, '*', 130, '*'],
            body: [
              [{ text: 'IMEI', bold: true, fillColor: '#F1F5F9' }, device.imei, { text: 'Serial No.', bold: true, fillColor: '#F1F5F9' }, device.serialNumber ?? '—'],
              [{ text: 'Model', bold: true, fillColor: '#F1F5F9' }, device.model ?? device.deviceModel?.model ?? '—', { text: 'Protocol', bold: true, fillColor: '#F1F5F9' }, `${canonicalProto.toUpperCase()} (${family?.engine ?? 'HYBRID'})`],
              [{ text: 'Server Host', bold: true, fillColor: '#F1F5F9' }, serverHost, { text: `${transport} Port`, bold: true, fillColor: '#F1F5F9' }, String(port)],
              [{ text: 'Carrier / APN', bold: true, fillColor: '#F1F5F9' }, `${carrier} · ${apn}`, { text: 'SIM ICCID', bold: true, fillColor: '#F1F5F9' }, sim?.iccid ?? 'Unassigned'],
              [{ text: 'APN User / Pass', bold: true, fillColor: '#F1F5F9' }, `${apnUser} / ${apnPasswordDisplay}`, { text: 'Interval (sec)', bold: true, fillColor: '#F1F5F9' }, `${intervalSec}s`],
              [{ text: 'Assigned Vehicle', bold: true, fillColor: '#F1F5F9' }, device.vehicle?.registrationNumber ?? 'Unassigned', { text: 'Lifecycle', bold: true, fillColor: '#F1F5F9' }, lifecycleStatus ?? 'STANDARD'],
              [{ text: 'Support', bold: true, fillColor: '#F1F5F9' }, supportContact, { text: 'Note', bold: true, fillColor: '#F1F5F9' }, verificationNote ?? 'Verify firmware before deployment'],
            ],
          },
          fontSize: 9,
          margin: [0, 0, 0, 14],
        },
        { text: '2. Wiring Diagram Reference', fontSize: 12, bold: true, color: '#0B1E3B', margin: [0, 0, 0, 6] },
        {
          table: {
            widths: [80, 65, 165, '*'],
            body: [
              [
                { text: 'Pin / Signal', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' },
                { text: 'Wire Color', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' },
                { text: 'Vehicle Connection', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' },
                { text: 'Installer Note', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' },
              ],
              ...wiringRows.map((w) => [w.wire, w.color, w.connectTo, w.note]),
            ],
          },
          fontSize: 9,
          margin: [0, 0, 0, 14],
        },
        { text: '3. Manufacturer Reference Commands (Verify Against Installed Firmware — Do NOT Auto-Send)', fontSize: 11, bold: true, color: '#0B1E3B', margin: [0, 0, 0, 6] },
        {
          text:
            (device.model ?? '').toUpperCase().includes('FMB920')
              ? 'WARNING: Teltonika FMB920 is 2G-ONLY and NOT COMPATIBLE with Australian cellular networks. Replace with FMC920/FMC130-ME3/FMC130-MCIB0.'
              : modelSms
                ? `${modelSms}${verificationNote ? `\n[Status: ${lifecycleStatus ?? 'CHECK'}] ${verificationNote}` : ''}`
                : canonicalProto === 'gt06'
                  ? `APN,${apn}#\nSERVER,1,${serverHost},${port},0#\nTIMER,${intervalSec},120#`
                  : canonicalProto === 'jt808'
                    ? `Point device to ${serverHost}:${port} (${transport}). Pending confirmation of Naturelink Protocol PDF / raw hex capture if installing NL01/NL02.`
                    : `  setparam 2001:${apn};2004:${serverHost};2005:${port};2006:0\n  getver\n  ggps\n[AU Note] FMC130-ME1 lacks Band 28. Use FMC130-ME3 or FMC130-MCIB0.`,
          fontSize: 9,
          margin: [0, 0, 0, 12],
          color: '#0F172A',
        },
        { text: '4. Post-Installation Checklist', fontSize: 12, bold: true, color: '#0B1E3B', margin: [0, 0, 0, 4] },
        {
          ul: [
            'Verify Power LED solid / GNSS LED blinking outdoors (clear sky view under dash).',
            'Confirm ignition ON/OFF toggles live in FleetPulse Tracking within 60 seconds.',
            'Upload before/after wiring photos and customer sign-off in /installations.',
          ],
          fontSize: 9,
          color: '#334155',
        },
      ],
    });
    const buffer = await pdfDoc.getBuffer();
    return Buffer.from(buffer);
  }

  async generateWiringDiagramSvg(modelId: string): Promise<string> {
    const model = await this.prisma.gpsDeviceModel.findFirst({
      where: { OR: [{ id: modelId }, { model: { equals: modelId, mode: 'insensitive' } }] },
    });
    if (!model) throw new NotFoundException('Device model not found.');
    const wires: Array<{ wire: string; color: string; connectTo: string; note: string }> =
      Array.isArray(model.wiringDiagram) && model.wiringDiagram.length > 0
        ? (model.wiringDiagram as Array<{ wire: string; color: string; connectTo: string; note: string }>)
        : [
            { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 12V/24V (5A fuse)', note: 'Battery +' },
            { wire: 'GND (-)', color: 'Black', connectTo: 'Chassis ground bolt', note: 'Bare metal' },
            { wire: 'DIN1 (IGN)', color: 'Yellow', connectTo: 'Switched ACC / ignition', note: 'Key ON high' },
            { wire: 'DOUT1', color: 'Blue', connectTo: 'Relay coil (Immobilizer)', note: 'Optional' },
          ];
    const colorMap: Record<string, string> = {
      Red: '#dc2626',
      Black: '#0f172a',
      Yellow: '#eab308',
      Blue: '#2563eb',
      Green: '#16a34a',
      White: '#94a3b8',
      Orange: '#f97316',
      Grey: '#64748b',
      Gray: '#64748b',
      Purple: '#9333ea',
      Brown: '#78350f',
      Pink: '#ec4899',
      'Black-white': '#475569',
    };
    const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const hasCableGroups = wires.some((w) => w.wire.startsWith('14-pin ·') || w.wire.startsWith('12-pin ·'));
    const groups: Array<{ title: string; items: typeof wires }> = hasCableGroups
      ? [
          { title: '14-PIN POWER & IO CABLE (14 PINS)', items: wires.filter((w) => w.wire.startsWith('14-pin ·')) },
          { title: '12-PIN SERIAL PORT CABLE (12 PINS)', items: wires.filter((w) => w.wire.startsWith('12-pin ·')) },
          { title: 'OTHER CONNECTORS', items: wires.filter((w) => !w.wire.startsWith('14-pin ·') && !w.wire.startsWith('12-pin ·')) },
        ].filter((g) => g.items.length > 0)
      : [{ title: 'TRACKER HARNESS', items: wires }];

    const labelX = hasCableGroups ? 265 : 195;
    const wireStartX = hasCableGroups ? 280 : 210;
    const wireEndX = hasCableGroups ? 410 : 380;
    const descX = wireEndX + 16;
    const width = hasCableGroups ? 1080 : 980;

    let cursorY = 92;
    const groupParts: string[] = [];
    for (const g of groups) {
      const boxH = g.items.length * 40 + 28;
      groupParts.push(
        `<rect x="24" y="${cursorY}" width="${wireStartX - 24}" height="${boxH}" fill="#e2e8f0" stroke="#94a3b8" rx="8"/>
        <text x="${24 + (wireStartX - 24) / 2}" y="${cursorY + 18}" text-anchor="middle" font-size="10" font-weight="700" font-family="Inter,Arial,sans-serif" fill="#0B1E3B">${esc(g.title)}</text>`,
      );
      g.items.forEach((w, i) => {
        const y = cursorY + 42 + i * 40;
        const stroke = colorMap[w.color] ?? '#334155';
        const displayWire = hasCableGroups ? w.wire.replace(/^(14-pin|12-pin) · /, '') : w.wire;
        groupParts.push(
          `<line x1="${wireStartX}" y1="${y}" x2="${wireEndX}" y2="${y}" stroke="${stroke}" stroke-width="4" stroke-linecap="round"/>
          <circle cx="${wireStartX}" cy="${y}" r="5" fill="${stroke}"/>
          <circle cx="${wireEndX}" cy="${y}" r="5" fill="${stroke}"/>
          <text x="${labelX}" y="${y + 4}" text-anchor="end" font-size="12" font-family="Inter,Arial,sans-serif" fill="#0B1E3B" font-weight="600">${esc(displayWire)}</text>
          <text x="${(wireStartX + wireEndX) / 2}" y="${y - 8}" text-anchor="middle" font-size="10" font-family="Inter,Arial,sans-serif" fill="#475569">${esc(w.color)}</text>
          <text x="${descX}" y="${y + 4}" font-size="12" font-family="Inter,Arial,sans-serif" fill="#0f172a">${esc(w.connectTo)} — ${esc(w.note)}</text>`,
        );
      });
      cursorY += boxH + 18;
    }

    const extraNote =
      model.model.toUpperCase() === 'NL01'
        ? 'Separate connectors (not harness pins): External GNSS antenna (SMA/MMCX) · 3.5mm audio jack (Cat-1 only)'
        : '';
    if (extraNote) {
      groupParts.push(
        `<text x="28" y="${cursorY + 12}" font-size="11" font-family="Inter,Arial,sans-serif" fill="#475569">${esc(extraNote)}</text>`,
      );
      cursorY += 28;
    }

    const h = cursorY + 20;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">
      <rect width="${width}" height="${h}" fill="#f8fafc" rx="12"/>
      <rect x="24" y="20" width="${width - 48}" height="52" fill="#0B1E3B" rx="8"/>
      <text x="44" y="47" font-size="16" font-weight="700" font-family="Inter,Arial,sans-serif" fill="#ffffff">${esc(model.brand)} ${esc(model.model)} — Wiring Reference</text>
      <text x="44" y="63" font-size="11" font-family="Inter,Arial,sans-serif" fill="#cbd5e1">Protocol: ${esc(model.protocol.toUpperCase())} · Default Port: ${model.defaultPort}${hasCableGroups ? ' · 14-pin Power &amp; IO + 12-pin Serial (26 pins)' : ` · ${wires.length} pins`} · FleetPulse Field Sheet</text>
      ${groupParts.join('\n      ')}
    </svg>`;
  }

  async verifyDevice(tenantId: string, dto: { deviceId?: string; imei?: string }) {
    const cleanImei = dto.imei?.replace(/\D/g, '');
    const device = await this.prisma.gpsDevice.findFirst({
      where: {
        tenantId,
        ...(dto.deviceId ? { id: dto.deviceId } : cleanImei ? { imei: cleanImei } : { id: '__none__' }),
      },
      include: {
        heartbeat: true,
        positions: { orderBy: { fixTime: 'desc' }, take: 1, select: { latitude: true, longitude: true, fixTime: true, valid: true } },
        simCards: { where: { deletedAt: null }, take: 1, select: { iccid: true, status: true, carrier: true } },
      },
    });
    if (!device) throw new NotFoundException('GPS device not found.');
    const lastPos = device.positions[0] ?? null;
    const isReceiving = Boolean(
      device.isOnline ||
        (device.lastCommunicationAt && Date.now() - device.lastCommunicationAt.getTime() < 5 * 60_000),
    );
    return {
      deviceId: device.id,
      imei: maskImei(device.imei),
      imeiMasked: maskImei(device.imei),
      online: isReceiving,
      heartbeatStatus: device.heartbeat?.status ?? (isReceiving ? 'ONLINE' : 'NEVER_CONNECTED'),
      lastCommunicationAt: device.lastCommunicationAt?.toISOString() ?? null,
      lastPosition: lastPos,
      sim: device.simCards[0] ? { ...device.simCards[0], iccid: maskIccid(device.simCards[0].iccid) } : null,
      message: isReceiving
        ? 'Device is actively communicating with FleetPulse.'
        : 'No recent telemetry packet received yet. Check SIM activation, APN settings, server host/port, and outdoor sky view.',
    };
  }

  async listSimCards(tenantId: string, filters: { carrier?: string; status?: string; search?: string }) {
    const sims = await this.prisma.simCard.findMany({
      where: {
        tenantId,
        ...(filters.carrier ? { carrier: filters.carrier } : {}),
        ...(filters.status ? { status: filters.status.toUpperCase() } : {}),
        ...(filters.search
          ? {
              OR: [
                { iccid: { contains: filters.search, mode: 'insensitive' } },
                { imsi: { contains: filters.search, mode: 'insensitive' } },
                { carrier: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        assignedToDevice: {
          select: { id: true, imei: true, model: true, vehicle: { select: { registrationNumber: true } } },
        },
      },
      orderBy: [{ status: 'asc' }, { dataUsedMb: 'desc' }],
    });

    return sims.map((s) => {
      const usagePct = s.dataLimitMb > 0 ? Number(((s.dataUsedMb / s.dataLimitMb) * 100).toFixed(1)) : 0;
      return { ...s, usagePct, over80Alert: usagePct >= 80 };
    });
  }

  async createSimCard(
    tenantId: string,
    dto: {
      iccid: string;
      imsi?: string;
      phoneNumber?: string;
      carrier: string;
      apn?: string;
      apnUser?: string;
      apnPassword?: string;
      notes?: string;
      dataLimitMb?: number;
      dataUsedMb?: number;
      status?: string;
      expiresAt?: string;
    },
  ) {
    const cleanIccid = String(dto.iccid ?? '').trim();
    if (cleanIccid.length < 15) {
      throw new BadRequestException('ICCID must be at least 15 characters.');
    }
    const carrierMeta = AU_CARRIERS.find((c) => c.name === dto.carrier || c.code === dto.carrier);
    const created = await this.prisma.simCard.create({
      data: {
        tenantId,
        iccid: cleanIccid,
        imsi: dto.imsi?.trim() || null,
        phoneNumber: dto.phoneNumber?.trim() || null,
        carrier: carrierMeta?.name ?? dto.carrier,
        apn: dto.apn?.trim() || carrierMeta?.apn || 'iot.1nce.net',
        apnUser: dto.apnUser?.trim() || null,
        apnPassword: dto.apnPassword?.trim() ? encryptSecret(dto.apnPassword.trim()) : null,
        notes: dto.notes?.trim() || null,
        dataLimitMb: dto.dataLimitMb ?? 500,
        dataUsedMb: dto.dataUsedMb ?? 0,
        status: dto.status ?? 'ACTIVE',
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });
    const safe = { ...created };
    delete (safe as { apnPassword?: string | null }).apnPassword;
    return { ...safe, hasApnPassword: Boolean(created.apnPassword), iccidMasked: maskIccid(created.iccid) };
  }

  async bulkImportSimCards(
    tenantId: string,
    rows: Array<{ iccid: string; imsi?: string; carrier: string; apn?: string; dataLimitMb?: number }>,
  ) {
    let created = 0;
    let skipped = 0;
    for (const r of rows) {
      try {
        await this.createSimCard(tenantId, r);
        created++;
      } catch {
        skipped++;
      }
    }
    return { total: rows.length, created, skipped };
  }

  async updateSimCard(tenantId: string, id: string, dto: { status?: string; dataUsedMb?: number; dataLimitMb?: number }) {
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    return this.prisma.simCard.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status.toUpperCase() } : {}),
        ...(dto.dataUsedMb !== undefined ? { dataUsedMb: Number(dto.dataUsedMb) } : {}),
        ...(dto.dataLimitMb !== undefined ? { dataLimitMb: Number(dto.dataLimitMb) } : {}),
      },
    });
  }

  listInstallations(tenantId: string) {
    return this.prisma.deviceInstallation.findMany({
      where: { tenantId },
      include: {
        device: { select: { id: true, imei: true, model: true, isOnline: true, lastCommunicationAt: true } },
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true } },
        technician: { select: { id: true, name: true, phone: true, region: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async scheduleInstallation(
    tenantId: string,
    dto: { deviceId: string; vehicleId?: string; technicianId?: string; scheduledAt?: string; notes?: string },
    actorEmail?: string,
  ) {
    const device = await this.prisma.gpsDevice.findFirst({ where: { id: dto.deviceId, tenantId } });
    if (!device) throw new NotFoundException('GPS device not found.');
    const inst = await this.prisma.deviceInstallation.create({
      data: {
        tenantId,
        deviceId: dto.deviceId,
        vehicleId: dto.vehicleId || device.vehicleId || null,
        technicianId: dto.technicianId || null,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : new Date(Date.now() + 86_400_000),
        status: 'SCHEDULED',
        notes: dto.notes ?? null,
      },
      include: { device: true, vehicle: true, technician: true },
    });
    await this.recordStep(tenantId, actorEmail ?? 'default', 'INSTALLATION_SCHEDULED', { installationId: inst.id });
    return inst;
  }

  async updateInstallation(
    tenantId: string,
    id: string,
    dto: { status?: string; technicianId?: string; notes?: string; beforePhotoUrl?: string; afterPhotoUrl?: string; wiringPhotoUrl?: string },
  ) {
    const existing = await this.prisma.deviceInstallation.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Installation not found.');
    return this.prisma.deviceInstallation.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status.toUpperCase() } : {}),
        ...(dto.technicianId !== undefined ? { technicianId: dto.technicianId || null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.beforePhotoUrl !== undefined ? { beforePhotoUrl: dto.beforePhotoUrl } : {}),
        ...(dto.afterPhotoUrl !== undefined ? { afterPhotoUrl: dto.afterPhotoUrl } : {}),
        ...(dto.wiringPhotoUrl !== undefined ? { wiringPhotoUrl: dto.wiringPhotoUrl } : {}),
      },
      include: { device: true, vehicle: true, technician: true },
    });
  }

  async completeInstallation(
    tenantId: string,
    id: string,
    dto: {
      beforePhotoUrl?: string;
      afterPhotoUrl?: string;
      wiringPhotoUrl?: string;
      signOffUrl?: string;
      notes?: string;
      verifyOnline?: boolean;
    },
    actorEmail?: string,
  ) {
    const existing = await this.prisma.deviceInstallation.findFirst({
      where: { id, tenantId },
      include: { device: true },
    });
    if (!existing) throw new NotFoundException('Installation not found.');
    const updated = await this.prisma.deviceInstallation.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        installedAt: new Date(),
        ...(dto.beforePhotoUrl !== undefined ? { beforePhotoUrl: dto.beforePhotoUrl } : {}),
        ...(dto.afterPhotoUrl !== undefined ? { afterPhotoUrl: dto.afterPhotoUrl } : {}),
        ...(dto.wiringPhotoUrl !== undefined ? { wiringPhotoUrl: dto.wiringPhotoUrl } : {}),
        ...(dto.signOffUrl !== undefined ? { signOffUrl: dto.signOffUrl } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.verifyOnline || existing.device.isOnline ? { verifiedOnlineAt: new Date() } : {}),
      },
      include: { device: true, vehicle: true, technician: true },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'INSTALLATION_COMPLETED',
        entity: 'DeviceInstallation',
        entityId: id,
        userEmail: actorEmail ?? 'technician',
        meta: { deviceId: existing.deviceId, imeiMasked: maskImei(existing.device.imei) },
      },
    });
    return updated;
  }

  async getProgress(tenantId: string, userId = 'default') {
    const steps = await this.prisma.onboardingStep.findMany({
      where: { tenantId, userId },
      orderBy: { completedAt: 'asc' },
    });
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { onboardingStep: true, onboardingCompleted: true },
    });
    const [deviceCount, simCount, installCount] = await Promise.all([
      this.prisma.gpsDevice.count({ where: { tenantId } }),
      this.prisma.simCard.count({ where: { tenantId } }),
      this.prisma.deviceInstallation.count({ where: { tenantId } }),
    ]);
    return {
      tenantStep: tenant?.onboardingStep ?? 0,
      completed: tenant?.onboardingCompleted ?? false,
      counts: { devices: deviceCount, simCards: simCount, installations: installCount },
      steps,
    };
  }

  recordStep(tenantId: string, userId: string, step: string, metadata?: Record<string, unknown>) {
    return this.prisma.onboardingStep.upsert({
      where: { tenantId_userId_step: { tenantId, userId, step } },
      update: { completedAt: new Date(), ...(metadata ? { metadata: metadata as object } : {}) },
      create: { tenantId, userId, step, ...(metadata ? { metadata: metadata as object } : {}) },
    });
  }
}
