import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { DeviceLifecycleStatus, EndpointEnvironment, Prisma, ProtocolEngine, ProtocolTransport } from '@prisma/client';
import { Roles } from '../auth/jwt-auth.guard.js';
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

@Roles('SUPER_ADMIN')
@Controller('api/admin')
export class AdminRegistryController {
  constructor(private readonly prisma: PrismaService) {}

  // --- Protocol Families ---
  @Get('protocols')
  listProtocols() {
    return this.prisma.protocolFamily.findMany({
      include: { endpoints: true, _count: { select: { models: true } } },
      orderBy: [{ engine: 'asc' }, { code: 'asc' }],
    });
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
      include: { protocolFamily: { select: { id: true, code: true, displayName: true, engine: true } } },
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
    const data: Prisma.GpsDeviceModelUpdateInput = {};
    if (body.brand !== undefined) data.brand = String(body.brand).trim();
    if (body.model !== undefined) data.model = String(body.model).trim();
    if (body.protocol !== undefined) data.protocol = String(body.protocol).trim().toLowerCase();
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
  listEndpoints() {
    return this.prisma.ingestionEndpoint.findMany({
      include: { protocolFamily: { select: { id: true, code: true, displayName: true } } },
      orderBy: [{ environment: 'asc' }, { port: 'asc' }],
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
    const transport = String(body.transport ?? 'TCP').toUpperCase();
    if (!protocolFamilyId || !host) throw new BadRequestException('protocolFamilyId and host are required.');
    if (!VALID_ENVS.has(env)) throw new BadRequestException('environment must be PROD or DEV.');
    if (!VALID_TRANSPORTS.has(transport)) throw new BadRequestException('Invalid transport.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new BadRequestException('Invalid port.');
    try {
      return await this.prisma.ingestionEndpoint.create({
        data: {
          protocolFamilyId,
          environment: env as EndpointEnvironment,
          host,
          port,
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
