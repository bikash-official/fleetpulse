import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { DeviceLifecycleStatus, EndpointEnvironment, Prisma, ProtocolEngine, ProtocolTransport } from '@prisma/client';
import { Roles } from '../auth/jwt-auth.guard.js';
import { GatewayService } from '../gateway/gateway.module.js';
import { ProtocolAdapterRegistry } from '../gateway/protocol-adapter.registry.js';
import { PrismaService } from '../prisma/prisma.service.js';

const VALID_ENGINES = new Set(['NATIVE', 'TRACCAR_BRIDGE', 'PENDING']);
const VALID_TRANSPORTS = new Set(['TCP', 'UDP', 'HTTP', 'HTTPS']);
const VALID_ENVS = new Set(['PROD', 'DEV']);
const VALID_LIFECYCLES = new Set([
  'SPECIFICATION_ONLY',
  'SERVER_PROTOCOL_VERIFIED',
  'UNVERIFIED_ON_BENCH',
  'PILOT_CERTIFIED',
  'SUPPLY_UNCONFIRMED',
  'END_OF_LIFE',
]);

function mapPrismaError(err: unknown, label: string): never {
  const code = (err as { code?: string })?.code;
  if (code === 'P2002') throw new ConflictException(`${label} already exists.`);
  if (code === 'P2025') throw new NotFoundException(`${label} not found.`);
  throw err;
}

interface CompatibilityChecklist {
  benchLoginCaptured?: boolean;
  benchGpsFixCaptured?: boolean;
  offlineTransitionVerified?: boolean;
  signedOffAt?: string | null;
  signedOffBy?: string | null;
  notes?: string | null;
}

function validateActivationGate(
  protocol: string,
  checklist: unknown,
  registry: ProtocolAdapterRegistry,
): void {
  const decoder = registry.hasDecoder(protocol);
  if (!decoder.supported) {
    throw new BadRequestException(
      `Cannot activate customer-facing model: protocol '${protocol}' has no registered decoder (CODE_ADAPTER_REQUIRED).`,
    );
  }
  const c = (checklist && typeof checklist === 'object' && !Array.isArray(checklist)
    ? checklist
    : {}) as CompatibilityChecklist;
  const missing: string[] = [];
  if (!c.benchLoginCaptured) missing.push('benchLoginCaptured');
  if (!c.benchGpsFixCaptured) missing.push('benchGpsFixCaptured');
  if (!c.offlineTransitionVerified) missing.push('offlineTransitionVerified');
  if (!c.signedOffAt) missing.push('signedOffAt');
  if (missing.length > 0) {
    throw new BadRequestException(
      `Cannot activate customer-facing model until compatibility checklist is complete. Missing: ${missing.join(', ')}.`,
    );
  }
}

function slugifyManufacturer(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

@Roles('SUPER_ADMIN')
@Controller('api/admin')
export class AdminRegistryController {
  private readonly fallbackRegistry = new ProtocolAdapterRegistry();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly registry?: ProtocolAdapterRegistry,
    @Optional() private readonly gateway?: GatewayService,
  ) {}

  private getRegistry(): ProtocolAdapterRegistry {
    return this.registry ?? this.fallbackRegistry;
  }

  // --- Manufacturers ---
  @Get('manufacturers')
  listManufacturers() {
    return this.prisma.manufacturer.findMany({
      include: { _count: { select: { models: true } } },
      orderBy: [{ name: 'asc' }],
    });
  }

  @Post('manufacturers')
  async createManufacturer(
    @Body()
    body: {
      name?: string;
      slug?: string;
      websiteUrl?: string | null;
      supportEmail?: string | null;
      notes?: string | null;
      isActive?: boolean;
    },
  ) {
    const name = String(body.name ?? '').trim();
    if (name.length < 2) throw new BadRequestException('Manufacturer name must be at least 2 characters.');
    const slug = slugifyManufacturer(body.slug?.trim() || name);
    if (!slug) throw new BadRequestException('Valid manufacturer slug is required.');
    try {
      return await this.prisma.manufacturer.create({
        data: {
          name,
          slug,
          websiteUrl: body.websiteUrl?.trim() || null,
          supportEmail: body.supportEmail?.trim() || null,
          notes: body.notes?.trim() || null,
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        },
      });
    } catch (err) {
      mapPrismaError(err, 'Manufacturer');
    }
  }

  @Patch('manufacturers/:id')
  async updateManufacturer(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      slug?: string;
      websiteUrl?: string | null;
      supportEmail?: string | null;
      notes?: string | null;
      isActive?: boolean;
    },
  ) {
    const data: Prisma.ManufacturerUpdateInput = {};
    if (body.name !== undefined) {
      const n = String(body.name).trim();
      if (n.length < 2) throw new BadRequestException('Manufacturer name must be at least 2 characters.');
      data.name = n;
    }
    if (body.slug !== undefined) {
      const s = slugifyManufacturer(String(body.slug));
      if (!s) throw new BadRequestException('Invalid manufacturer slug.');
      data.slug = s;
    }
    if (body.websiteUrl !== undefined) data.websiteUrl = body.websiteUrl?.trim() || null;
    if (body.supportEmail !== undefined) data.supportEmail = body.supportEmail?.trim() || null;
    if (body.notes !== undefined) data.notes = body.notes?.trim() || null;
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    try {
      return await this.prisma.manufacturer.update({ where: { id }, data });
    } catch (err) {
      mapPrismaError(err, 'Manufacturer');
    }
  }

  @Delete('manufacturers/:id')
  async deleteManufacturer(@Param('id') id: string) {
    try {
      await this.prisma.manufacturer.delete({ where: { id } });
      return { deleted: true, id };
    } catch (err) {
      mapPrismaError(err, 'Manufacturer');
    }
  }

  // --- Decoders (honest live runtime capability list) ---
  @Get('decoders')
  async listDecoders() {
    const reg = this.getRegistry();
    const listeners = this.gateway?.getMetrics().listeners ?? [];
    const listenerMap = new Map(listeners.map((l) => [l.protocol.toLowerCase(), l]));
    const registered = reg.listRegisteredDecoders().map((d) => {
      const listener = listenerMap.get(d.key.toLowerCase());
      return {
        ...d,
        status: d.engine === 'NATIVE' ? 'SUPPORTED' : 'EXTERNAL_BRIDGE',
        listening: listener ? listener.listening : false,
        boundPort: listener?.port ?? d.defaultInternalPort,
      };
    });
    const dbProtocols = await this.prisma.protocolFamily.findMany({
      select: { id: true, code: true, displayName: true, engine: true, defaultPort: true, defaultTransport: true },
      orderBy: [{ code: 'asc' }],
    });
    const unregistered = dbProtocols
      .filter((p) => !reg.hasDecoder(p.code).supported)
      .map((p) => ({
        key: p.code,
        engine: 'NONE' as const,
        transport: p.defaultTransport,
        defaultPublicPort: p.defaultPort,
        defaultInternalPort: null,
        supportedModels: [],
        aliases: [],
        packetFormat: 'No decoder adapter registered',
        authMethod: 'UNKNOWN',
        active: false,
        status: 'CODE_ADAPTER_REQUIRED',
        listening: false,
        boundPort: null,
      }));
    return { decoders: [...registered, ...unregistered] };
  }

  // --- Protocol Families ---
  @Get('protocols')
  listProtocols() {
    const reg = this.getRegistry();
    return this.prisma.protocolFamily
      .findMany({
        include: { endpoints: true, _count: { select: { models: true } } },
        orderBy: [{ engine: 'asc' }, { code: 'asc' }],
      })
      .then((rows) =>
        rows.map((p) => {
          const check = reg.hasDecoder(p.code);
          return {
            ...p,
            decoderSupported: check.supported,
            decoderStatus: check.supported ? check.engine : 'CODE_ADAPTER_REQUIRED',
          };
        }),
      );
  }

  @Post('protocols')
  async createProtocol(
    @Body()
    body: {
      code?: string;
      displayName?: string;
      aliases?: string[];
      engine?: string;
      adapterKey?: string | null;
      defaultTransport?: string;
      defaultPort?: number;
      capabilities?: Prisma.InputJsonValue;
      framingNotes?: string | null;
      status?: string;
    },
  ) {
    const code = String(body.code ?? '').trim().toLowerCase();
    const displayName = String(body.displayName ?? '').trim();
    const engine = String(body.engine ?? 'TRACCAR_BRIDGE').toUpperCase();
    const transport = String(body.defaultTransport ?? 'TCP').toUpperCase();
    const defaultPort = Number(body.defaultPort);
    if (!code || !displayName) throw new BadRequestException('code and displayName are required.');
    if (!VALID_ENGINES.has(engine)) throw new BadRequestException('Invalid protocol engine.');
    if (!VALID_TRANSPORTS.has(transport)) throw new BadRequestException('Invalid transport.');
    if (!Number.isInteger(defaultPort) || defaultPort < 1 || defaultPort > 65535) {
      throw new BadRequestException('defaultPort must be an integer between 1 and 65535.');
    }
    try {
      return await this.prisma.protocolFamily.create({
        data: {
          code,
          displayName,
          aliases: Array.isArray(body.aliases) ? body.aliases.map((a) => String(a).trim().toLowerCase()).filter(Boolean) : [],
          engine: engine as ProtocolEngine,
          adapterKey: body.adapterKey ?? null,
          defaultTransport: transport as ProtocolTransport,
          defaultPort,
          capabilities: body.capabilities ?? {},
          framingNotes: body.framingNotes ?? null,
          status: String(body.status ?? 'ACTIVE').trim().toUpperCase(),
        },
      });
    } catch (err) {
      mapPrismaError(err, 'Protocol family');
    }
  }

  @Patch('protocols/:id')
  async updateProtocol(
    @Param('id') id: string,
    @Body()
    body: {
      displayName?: string;
      aliases?: string[];
      engine?: string;
      adapterKey?: string | null;
      defaultTransport?: string;
      defaultPort?: number;
      capabilities?: Prisma.InputJsonValue;
      framingNotes?: string | null;
      status?: string;
    },
  ) {
    const data: Prisma.ProtocolFamilyUpdateInput = {};
    if (body.displayName !== undefined) data.displayName = String(body.displayName).trim();
    if (body.aliases !== undefined) data.aliases = body.aliases.map((a) => String(a).trim().toLowerCase()).filter(Boolean);
    if (body.engine !== undefined) {
      const e = body.engine.toUpperCase();
      if (!VALID_ENGINES.has(e)) throw new BadRequestException('Invalid protocol engine.');
      data.engine = e as ProtocolEngine;
    }
    if (body.adapterKey !== undefined) data.adapterKey = body.adapterKey;
    if (body.defaultTransport !== undefined) {
      const t = body.defaultTransport.toUpperCase();
      if (!VALID_TRANSPORTS.has(t)) throw new BadRequestException('Invalid transport.');
      data.defaultTransport = t as ProtocolTransport;
    }
    if (body.defaultPort !== undefined) {
      const p = Number(body.defaultPort);
      if (!Number.isInteger(p) || p < 1 || p > 65535) throw new BadRequestException('Invalid defaultPort.');
      data.defaultPort = p;
    }
    if (body.capabilities !== undefined) data.capabilities = body.capabilities;
    if (body.framingNotes !== undefined) data.framingNotes = body.framingNotes;
    if (body.status !== undefined) data.status = String(body.status).trim().toUpperCase();
    try {
      return await this.prisma.protocolFamily.update({ where: { id }, data });
    } catch (err) {
      mapPrismaError(err, 'Protocol family');
    }
  }

  @Delete('protocols/:id')
  async deleteProtocol(@Param('id') id: string) {
    try {
      await this.prisma.protocolFamily.delete({ where: { id } });
      return { deleted: true, id };
    } catch (err) {
      mapPrismaError(err, 'Protocol family');
    }
  }

  // --- Device Models ---
  @Get('device-models')
  listDeviceModels() {
    return this.prisma.gpsDeviceModel.findMany({
      include: {
        protocolFamily: { select: { id: true, code: true, displayName: true, engine: true } },
        manufacturer: { select: { id: true, name: true, slug: true } },
      },
      orderBy: [{ brand: 'asc' }, { model: 'asc' }],
    });
  }

  @Post('device-models')
  async createDeviceModel(
    @Body()
    body: {
      brand?: string;
      model?: string;
      protocol?: string;
      defaultPort?: number;
      features?: Prisma.InputJsonValue;
      wiringDiagram?: Prisma.InputJsonValue;
      imageUrl?: string | null;
      protocolFamilyId?: string | null;
      manufacturerId?: string | null;
      modelNumber?: string | null;
      packetFormat?: string | null;
      authMethod?: string | null;
      telemetryFields?: Prisma.InputJsonValue;
      heartbeatIntervalSec?: number;
      defaultReportingIntervalSec?: number;
      offlineThresholdSec?: number | null;
      gpsStaleThresholdSec?: number;
      documentationUrl?: string | null;
      isActiveForCustomers?: boolean;
      compatibilityChecklist?: Prisma.InputJsonValue;
      sku?: string | null;
      cellular?: string | null;
      bands?: string | null;
      auBand28?: boolean;
      auCompatible?: boolean | null;
      lifecycleStatus?: string;
      verificationNote?: string | null;
      smsTemplates?: Prisma.InputJsonValue;
      limitations?: Prisma.InputJsonValue;
    },
  ) {
    const brand = String(body.brand ?? '').trim();
    const model = String(body.model ?? '').trim();
    const protocol = String(body.protocol ?? '').trim().toLowerCase();
    const defaultPort = Number(body.defaultPort);
    const lifecycle = String(body.lifecycleStatus ?? 'SPECIFICATION_ONLY').toUpperCase();
    if (!brand || !model || !protocol) throw new BadRequestException('brand, model, and protocol are required.');
    if (!Number.isInteger(defaultPort) || defaultPort < 1 || defaultPort > 65535) {
      throw new BadRequestException('defaultPort must be an integer between 1 and 65535.');
    }
    if (!VALID_LIFECYCLES.has(lifecycle)) throw new BadRequestException('Invalid lifecycleStatus.');
    if (body.isActiveForCustomers === true) {
      validateActivationGate(protocol, body.compatibilityChecklist, this.getRegistry());
    }
    const heartbeatIntervalSec = body.heartbeatIntervalSec !== undefined ? Number(body.heartbeatIntervalSec) : 180;
    const defaultReportingIntervalSec = body.defaultReportingIntervalSec !== undefined ? Number(body.defaultReportingIntervalSec) : 30;
    const gpsStaleThresholdSec = body.gpsStaleThresholdSec !== undefined ? Number(body.gpsStaleThresholdSec) : 300;
    const offlineThresholdSec =
      body.offlineThresholdSec === null || body.offlineThresholdSec === undefined ? null : Number(body.offlineThresholdSec);
    if (!Number.isInteger(heartbeatIntervalSec) || heartbeatIntervalSec < 15) {
      throw new BadRequestException('heartbeatIntervalSec must be an integer >= 15.');
    }
    if (!Number.isInteger(defaultReportingIntervalSec) || defaultReportingIntervalSec < 5) {
      throw new BadRequestException('defaultReportingIntervalSec must be an integer >= 5.');
    }
    if (!Number.isInteger(gpsStaleThresholdSec) || gpsStaleThresholdSec < 30) {
      throw new BadRequestException('gpsStaleThresholdSec must be an integer >= 30.');
    }
    if (offlineThresholdSec !== null && (!Number.isInteger(offlineThresholdSec) || offlineThresholdSec < heartbeatIntervalSec)) {
      throw new BadRequestException('offlineThresholdSec must be an integer >= heartbeatIntervalSec.');
    }
    try {
      return await this.prisma.gpsDeviceModel.create({
        data: {
          brand,
          model,
          protocol,
          defaultPort,
          features: body.features ?? {},
          wiringDiagram: body.wiringDiagram ?? undefined,
          imageUrl: body.imageUrl ?? null,
          protocolFamilyId: body.protocolFamilyId ?? null,
          manufacturerId: body.manufacturerId ?? null,
          modelNumber: body.modelNumber?.trim() || null,
          packetFormat: body.packetFormat?.trim() || null,
          authMethod: body.authMethod?.trim() || null,
          telemetryFields: body.telemetryFields ?? undefined,
          heartbeatIntervalSec,
          defaultReportingIntervalSec,
          offlineThresholdSec,
          gpsStaleThresholdSec,
          documentationUrl: body.documentationUrl?.trim() || null,
          isActiveForCustomers: Boolean(body.isActiveForCustomers),
          compatibilityChecklist: body.compatibilityChecklist ?? undefined,
          sku: body.sku ?? null,
          cellular: body.cellular ?? null,
          bands: body.bands ?? null,
          auBand28: Boolean(body.auBand28),
          auCompatible: body.auCompatible ?? null,
          lifecycleStatus: lifecycle as DeviceLifecycleStatus,
          verificationNote: body.verificationNote ?? null,
          smsTemplates: body.smsTemplates ?? undefined,
          limitations: body.limitations ?? undefined,
        },
      });
    } catch (err) {
      mapPrismaError(err, 'Device model');
    }
  }

  @Patch('device-models/:id')
  async updateDeviceModel(
    @Param('id') id: string,
    @Body()
    body: {
      brand?: string;
      model?: string;
      protocol?: string;
      defaultPort?: number;
      features?: Prisma.InputJsonValue;
      wiringDiagram?: Prisma.InputJsonValue;
      imageUrl?: string | null;
      protocolFamilyId?: string | null;
      manufacturerId?: string | null;
      modelNumber?: string | null;
      packetFormat?: string | null;
      authMethod?: string | null;
      telemetryFields?: Prisma.InputJsonValue;
      heartbeatIntervalSec?: number;
      defaultReportingIntervalSec?: number;
      offlineThresholdSec?: number | null;
      gpsStaleThresholdSec?: number;
      documentationUrl?: string | null;
      isActiveForCustomers?: boolean;
      compatibilityChecklist?: Prisma.InputJsonValue;
      sku?: string | null;
      cellular?: string | null;
      bands?: string | null;
      auBand28?: boolean;
      auCompatible?: boolean | null;
      lifecycleStatus?: string;
      verificationNote?: string | null;
      smsTemplates?: Prisma.InputJsonValue;
      limitations?: Prisma.InputJsonValue;
    },
  ) {
    const existing = await this.prisma.gpsDeviceModel.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Device model not found.');

    const nextProtocol = body.protocol !== undefined ? String(body.protocol).trim().toLowerCase() : existing.protocol;
    const nextChecklist =
      body.compatibilityChecklist !== undefined ? body.compatibilityChecklist : existing.compatibilityChecklist;
    const nextActive = body.isActiveForCustomers !== undefined ? Boolean(body.isActiveForCustomers) : existing.isActiveForCustomers;
    if (nextActive && (body.isActiveForCustomers === true || body.protocol !== undefined || body.compatibilityChecklist !== undefined)) {
      validateActivationGate(nextProtocol, nextChecklist, this.getRegistry());
    }

    const data: Prisma.GpsDeviceModelUpdateInput = {};
    if (body.brand !== undefined) data.brand = String(body.brand).trim();
    if (body.model !== undefined) data.model = String(body.model).trim();
    if (body.protocol !== undefined) data.protocol = nextProtocol;
    if (body.defaultPort !== undefined) {
      const p = Number(body.defaultPort);
      if (!Number.isInteger(p) || p < 1 || p > 65535) throw new BadRequestException('Invalid defaultPort.');
      data.defaultPort = p;
    }
    if (body.features !== undefined) data.features = body.features;
    if (body.wiringDiagram !== undefined) data.wiringDiagram = body.wiringDiagram;
    if (body.imageUrl !== undefined) data.imageUrl = body.imageUrl;
    if (body.protocolFamilyId !== undefined) {
      data.protocolFamily = body.protocolFamilyId ? { connect: { id: body.protocolFamilyId } } : { disconnect: true };
    }
    if (body.manufacturerId !== undefined) {
      data.manufacturer = body.manufacturerId ? { connect: { id: body.manufacturerId } } : { disconnect: true };
    }
    if (body.modelNumber !== undefined) data.modelNumber = body.modelNumber?.trim() || null;
    if (body.packetFormat !== undefined) data.packetFormat = body.packetFormat?.trim() || null;
    if (body.authMethod !== undefined) data.authMethod = body.authMethod?.trim() || null;
    if (body.telemetryFields !== undefined) data.telemetryFields = body.telemetryFields;
    if (body.heartbeatIntervalSec !== undefined) {
      const v = Number(body.heartbeatIntervalSec);
      if (!Number.isInteger(v) || v < 15) throw new BadRequestException('heartbeatIntervalSec must be >= 15.');
      data.heartbeatIntervalSec = v;
    }
    if (body.defaultReportingIntervalSec !== undefined) {
      const v = Number(body.defaultReportingIntervalSec);
      if (!Number.isInteger(v) || v < 5) throw new BadRequestException('defaultReportingIntervalSec must be >= 5.');
      data.defaultReportingIntervalSec = v;
    }
    if (body.offlineThresholdSec !== undefined) {
      if (body.offlineThresholdSec === null) data.offlineThresholdSec = null;
      else {
        const v = Number(body.offlineThresholdSec);
        if (!Number.isInteger(v) || v < 15) throw new BadRequestException('offlineThresholdSec must be >= 15.');
        data.offlineThresholdSec = v;
      }
    }
    if (body.gpsStaleThresholdSec !== undefined) {
      const v = Number(body.gpsStaleThresholdSec);
      if (!Number.isInteger(v) || v < 30) throw new BadRequestException('gpsStaleThresholdSec must be >= 30.');
      data.gpsStaleThresholdSec = v;
    }
    if (body.documentationUrl !== undefined) data.documentationUrl = body.documentationUrl?.trim() || null;
    if (body.isActiveForCustomers !== undefined) data.isActiveForCustomers = Boolean(body.isActiveForCustomers);
    if (body.compatibilityChecklist !== undefined) data.compatibilityChecklist = body.compatibilityChecklist;
    if (body.sku !== undefined) data.sku = body.sku;
    if (body.cellular !== undefined) data.cellular = body.cellular;
    if (body.bands !== undefined) data.bands = body.bands;
    if (body.auBand28 !== undefined) data.auBand28 = Boolean(body.auBand28);
    if (body.auCompatible !== undefined) data.auCompatible = body.auCompatible;
    if (body.lifecycleStatus !== undefined) {
      const lc = body.lifecycleStatus.toUpperCase();
      if (!VALID_LIFECYCLES.has(lc)) throw new BadRequestException('Invalid lifecycleStatus.');
      data.lifecycleStatus = lc as DeviceLifecycleStatus;
    }
    if (body.verificationNote !== undefined) data.verificationNote = body.verificationNote;
    if (body.smsTemplates !== undefined) data.smsTemplates = body.smsTemplates;
    if (body.limitations !== undefined) data.limitations = body.limitations;
    try {
      return await this.prisma.gpsDeviceModel.update({ where: { id }, data });
    } catch (err) {
      mapPrismaError(err, 'Device model');
    }
  }

  @Delete('device-models/:id')
  async deleteDeviceModel(@Param('id') id: string) {
    try {
      await this.prisma.gpsDeviceModel.delete({ where: { id } });
      return { deleted: true, id };
    } catch (err) {
      mapPrismaError(err, 'Device model');
    }
  }

  // --- Ingestion Endpoints ---
  @Get('endpoints')
  async listEndpoints() {
    const reg = this.getRegistry();
    const listeners = this.gateway?.getMetrics().listeners ?? [];
    const listenerMap = new Map(listeners.map((l) => [l.protocol.toLowerCase(), l]));
    const rows = await this.prisma.ingestionEndpoint.findMany({
      include: { protocolFamily: { select: { id: true, code: true, displayName: true, engine: true } } },
      orderBy: [{ environment: 'asc' }, { port: 'asc' }],
    });
    return rows.map((ep) => {
      const code = ep.protocolFamily.code.toLowerCase();
      const listener = listenerMap.get(code);
      const decoder = reg.hasDecoder(code);
      return {
        ...ep,
        publicPort: ep.port,
        resolvedInternalPort: ep.internalPort ?? reg.getInternalListenerPort(code),
        decoderSupported: decoder.supported,
        listenerActive: listener ? listener.listening : false,
      };
    });
  }

  @Post('endpoints')
  async createEndpoint(
    @Body()
    body: {
      protocolFamilyId?: string;
      environment?: string;
      host?: string;
      port?: number;
      internalPort?: number | null;
      transport?: string;
      tlsEnabled?: boolean;
      isActive?: boolean;
      publicDisplay?: boolean;
      notes?: string | null;
    },
  ) {
    const protocolFamilyId = String(body.protocolFamilyId ?? '').trim();
    const env = String(body.environment ?? 'PROD').toUpperCase();
    const host = String(body.host ?? '').trim();
    const port = Number(body.port);
    const internalPort = body.internalPort === null || body.internalPort === undefined ? null : Number(body.internalPort);
    const transport = String(body.transport ?? 'TCP').toUpperCase();
    if (!protocolFamilyId || !host) throw new BadRequestException('protocolFamilyId and host are required.');
    if (!VALID_ENVS.has(env)) throw new BadRequestException('environment must be PROD or DEV.');
    if (!VALID_TRANSPORTS.has(transport)) throw new BadRequestException('Invalid transport.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new BadRequestException('Invalid port.');
    if (internalPort !== null && (!Number.isInteger(internalPort) || internalPort < 1 || internalPort > 65535)) {
      throw new BadRequestException('Invalid internalPort.');
    }
    try {
      return await this.prisma.ingestionEndpoint.create({
        data: {
          protocolFamilyId,
          environment: env as EndpointEnvironment,
          host,
          port,
          internalPort,
          transport: transport as ProtocolTransport,
          tlsEnabled: Boolean(body.tlsEnabled),
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
          publicDisplay: body.publicDisplay !== undefined ? Boolean(body.publicDisplay) : true,
          notes: body.notes ?? null,
        },
      });
    } catch (err) {
      mapPrismaError(err, 'Ingestion endpoint');
    }
  }

  @Patch('endpoints/:id')
  async updateEndpoint(
    @Param('id') id: string,
    @Body()
    body: {
      environment?: string;
      host?: string;
      port?: number;
      internalPort?: number | null;
      transport?: string;
      tlsEnabled?: boolean;
      isActive?: boolean;
      publicDisplay?: boolean;
      notes?: string | null;
    },
  ) {
    const data: Prisma.IngestionEndpointUpdateInput = {};
    if (body.environment !== undefined) {
      const env = body.environment.toUpperCase();
      if (!VALID_ENVS.has(env)) throw new BadRequestException('Invalid environment.');
      data.environment = env as EndpointEnvironment;
    }
    if (body.host !== undefined) data.host = String(body.host).trim();
    if (body.port !== undefined) {
      const p = Number(body.port);
      if (!Number.isInteger(p) || p < 1 || p > 65535) throw new BadRequestException('Invalid port.');
      data.port = p;
    }
    if (body.internalPort !== undefined) {
      if (body.internalPort === null) data.internalPort = null;
      else {
        const ip = Number(body.internalPort);
        if (!Number.isInteger(ip) || ip < 1 || ip > 65535) throw new BadRequestException('Invalid internalPort.');
        data.internalPort = ip;
      }
    }
    if (body.transport !== undefined) {
      const t = body.transport.toUpperCase();
      if (!VALID_TRANSPORTS.has(t)) throw new BadRequestException('Invalid transport.');
      data.transport = t as ProtocolTransport;
    }
    if (body.tlsEnabled !== undefined) data.tlsEnabled = Boolean(body.tlsEnabled);
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    if (body.publicDisplay !== undefined) data.publicDisplay = Boolean(body.publicDisplay);
    if (body.notes !== undefined) data.notes = body.notes;
    try {
      return await this.prisma.ingestionEndpoint.update({ where: { id }, data });
    } catch (err) {
      mapPrismaError(err, 'Ingestion endpoint');
    }
  }

  @Delete('endpoints/:id')
  async deleteEndpoint(@Param('id') id: string) {
    try {
      await this.prisma.ingestionEndpoint.delete({ where: { id } });
      return { deleted: true, id };
    } catch (err) {
      mapPrismaError(err, 'Ingestion endpoint');
    }
  }
}
