import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { Roles } from '../auth/jwt-auth.guard.js';
import { GatewayModule, GatewayService } from '../gateway/gateway.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalizeProtocol } from '../vehicles/server-address.service.js';
import { AdminRegistryController } from './admin-registry.controller.js';

export type VerificationStage =
  | 'SPECIFICATION_VERIFIED'
  | 'CONFIGURATION_VERIFIED'
  | 'SIM_NETWORK_VERIFIED'
  | 'SERVER_PROTOCOL_VERIFIED'
  | 'PHYSICAL_BENCH_VERIFIED'
  | 'FIELD_VERIFIED'
  | 'END_OF_LIFE'
  | 'SUPPLY_UNCONFIRMED';

interface DeviceVariant {
  variantCode: string;
  modemModule: string;
  bands: string;
  band28: boolean;
  auCompatible: boolean;
  ipv6Notes: string;
}

interface DeviceCompatMeta {
  transports: string[];
  recommendedPort: number;
  intervalSec: number;
  tlsSupport: string;
  firmwareRef: string;
  supportedAuOperators: string[];
  variants: DeviceVariant[];
  smsCommands: string[];
  limitations: string[];
  cellular: string;
  completedStages: VerificationStage[];
  unverifiedStages: VerificationStage[];
}

const COMPAT_META: Record<string, DeviceCompatMeta> = {
  FMC130: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'TLS v1.1 / v1.2 supported (no native 464XLAT)',
    firmwareRef: '03.29.00.Rev.xx+ (verify against exact unit)',
    supportedAuOperators: ['Telstra IoT (ME3/MCIB0 only, IPv6 SS caution)', 'Optus IoT', 'Vodafone/TPG IoT', '1NCE roaming'],
    variants: [
      { variantCode: 'FMC130-ME1', modemModule: 'MeiG SLM320-E1', bands: 'LTE FDD B1/B3/B5/B7/B8/B20; TDD B38/B40/B41', band28: false, auCompatible: false, ipv6Notes: 'No Band 28 — NOT recommended for AU.' },
      { variantCode: 'FMC130-ME3', modemModule: 'MeiG SLM320-E2', bands: 'LTE FDD B1/B3/B7/B8/B20/B28; TDD B38/B40/B41', band28: true, auCompatible: true, ipv6Notes: 'No native 464XLAT; requires Dual-Stack IPv4v6 APN or native IPv6 server.' },
      { variantCode: 'FMC130-MCIB0', modemModule: 'MeiG SLM320-LA', bands: 'LTE FDD B1/B2/B3/B4/B5/B7/B8/B20/B28; TDD B40', band28: true, auCompatible: true, ipv6Notes: 'No native 464XLAT; requires Dual-Stack IPv4v6 APN or native IPv6 server.' },
    ],
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0', '  getinfo'],
    limitations: [
      'DO NOT treat all FMC130 SKUs as Band 28 compatible — FMC130-ME1 lacks Band 28.',
      'Telstra telstra.m2m onboards to IPv6 Single-Stack from 1 Jul 2026; FMC130 lacks native 464XLAT.',
      'Reference SMS commands — verify against installed firmware; never auto-send.',
    ],
    cellular: '4G LTE Cat-1 (variant-dependent Band 28)',
    completedStages: ['SPECIFICATION_VERIFIED', 'SERVER_PROTOCOL_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  FMB140: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'TLS v1.1 / v1.2 (verify 4G modem SKU)',
    firmwareRef: '03.29.xx+ (verify CAN adapter rev)',
    supportedAuOperators: ['Confirm exact LTE SKU Band 28 before purchase'],
    variants: [],
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0', '  lvcangetinfo'],
    limitations: ['2G-only FMB140 SKUs exist — confirm 4G Band 28 hardware before AU rollout.'],
    cellular: '2G/4G SKU-dependent',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  FMB920: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'N/A in AU (2G shutdown)',
    firmwareRef: 'Legacy 2G GSM only',
    supportedAuOperators: ['NONE — Incompatible with Australian networks'],
    variants: [
      { variantCode: 'FMB920 (2G)', modemModule: 'Quad-band GSM 850/900/1800/1900', bands: '2G GSM only', band28: false, auCompatible: false, ipv6Notes: 'AU 2G shut down (2016–2018). Use FMC920 (Cat-1) or FMM920 (Cat-M1/NB-IoT).' },
    ],
    smsCommands: ['NOT APPLICABLE FOR AUSTRALIA — 2G ONLY'],
    limitations: ['UNSUITABLE FOR AUSTRALIA: Telstra/Optus shut down 2G in 2016, Vodafone in 2018, and 3G in 2024. Do not deploy.'],
    cellular: '2G GSM ONLY — NOT AU COMPATIBLE',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['SIM_NETWORK_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  'JM-LL01': {
    transports: ['TCP'],
    recommendedPort: 5023,
    intervalSec: 43200,
    tlsSupport: 'Unverified — confirm SKU/firmware datasheet',
    firmwareRef: 'Jimi IoT / Concox GT06-based (verify SKU)',
    supportedAuOperators: ['Telstra IoT Cat-M1/NB2 (verify cert)', 'Optus IoT', '1NCE roaming'],
    variants: [
      { variantCode: 'JM-LL01 (Global Cat-M1/NB2)', modemModule: 'LTE Cat-M1 / NB2 + 2G fallback', bands: 'B1/B2/B3/B4/B5/B8/B12/B13/B18/B19/B20/B26/B28/B66', band28: true, auCompatible: true, ipv6Notes: 'Battery sleeping asset tracker (10,000mAh); configure SLEEPING_ASSET heartbeat profile.' },
    ],
    smsCommands: ['APN,<APN>#', 'SERVER,1,<HOST>,5023,0#', 'TIMER,60,300#'],
    limitations: [
      'Deep-sleep intervals trigger false OFFLINE unless deviceProfile=SLEEPING_ASSET is set.',
      'Obtain exact vendor protocol sheet for purchased SKU — do not assume GT06 parity without bench test.',
    ],
    cellular: '4G LTE Cat-M1 / NB2 (Band 28)',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  GT06: {
    transports: ['TCP'],
    recommendedPort: 5023,
    intervalSec: 30,
    tlsSupport: 'None (plaintext TCP — require VPN/APN)',
    firmwareRef: 'Multiple clone variants exist',
    supportedAuOperators: ['Verify exact 4G Band 28 variant'],
    variants: [],
    smsCommands: ['APN,<APN>#', 'SERVER,1,<HOST>,5023,0#'],
    limitations: ['Many legacy GT06 units are 2G-only or uncertified clones; verify Band 28 + protocol docs before purchase.'],
    cellular: '2G/4G variant dependent',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  GV75: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5004,
    intervalSec: 30,
    tlsSupport: 'Via Traccar bridge / VPN',
    firmwareRef: 'Queclink @Track protocol',
    supportedAuOperators: ['Verify exact 4G AU regional variant'],
    variants: [],
    smsCommands: ['Configure via Queclink ManageTool -> <HOST>:5004'],
    limitations: ['Routed via Traccar 6.18.1 bridge port 5004 (not native adapter).'],
    cellular: '4G LTE Cat-1 / 3G legacy',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  'LMU-3030': {
    transports: ['UDP'],
    recommendedPort: 5082,
    intervalSec: 30,
    tlsSupport: 'Via VPN / private APN',
    firmwareRef: 'CalAmp LM Direct',
    supportedAuOperators: ['Verify Telstra/Optus Band 28 certification'],
    variants: [],
    smsCommands: ['Configure via CalAmp PULS / LM Direct -> <HOST>:5082 (UDP)'],
    limitations: ['Routed via Traccar 6.18.1 bridge UDP port 5082 (NOT 5013, which is H02).'],
    cellular: '4G LTE Cat-M1',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  'FM-Eco4': {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5046,
    intervalSec: 30,
    tlsSupport: 'Verify firmware rev',
    firmwareRef: 'Ruptela Device Center',
    supportedAuOperators: ['Verify 4G Band 28 variant'],
    variants: [],
    smsCommands: ['Configure via Ruptela Device Center -> <HOST>:5046'],
    limitations: ['Routed via Traccar 6.18.1 bridge port 5046.'],
    cellular: '4G LTE Cat-1 / 2G fallback',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  FTM927: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'TLS / DTLS supported (Codec 8 Extended)',
    firmwareRef: 'Next-gen FTM firmware (verify distributor rev)',
    supportedAuOperators: ['Telstra IoT Cat-M1/NB2 (verify IPv6 SS vs IPv4v6 APN)', 'Optus IoT Cat-M1', '1NCE roaming'],
    variants: [
      { variantCode: 'FTM927-Q5AB0', modemModule: 'Quectel BG95-M6', bands: 'Cat-M1 B1/2/3/4/5/8/12/13/18/19/20/25/26/27/B28/66/85; NB2 incl. B28', band28: true, auCompatible: true, ipv6Notes: 'PDP supports IPv4/IPv6/IPv4v6; RCM certified. Verify stock/order code before pilot.' },
    ],
    smsCommands: ['Verify exact FTM927 firmware command syntax via Teltonika Configurator (do NOT assume FMB commands blindly)'],
    limitations: [
      'New launch hardware — mark SUPPLY_UNCONFIRMED until Australian distributor confirms stock & exact order code.',
      'No physical bench test completed yet.',
    ],
    cellular: '4G LTE Cat-M1 / NB2 + Dead Reckoning + BLE 5.4 LE (Band 28)',
    completedStages: ['SPECIFICATION_VERIFIED', 'SERVER_PROTOCOL_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED', 'SUPPLY_UNCONFIRMED'],
  },
  FMM920: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'TLS / DTLS supported',
    firmwareRef: 'FMM platform firmware',
    supportedAuOperators: ['Telstra IoT Cat-M1', 'Optus IoT Cat-M1', '1NCE roaming'],
    variants: [
      { variantCode: 'FMM920 (BG95-M3)', modemModule: 'Quectel BG95-M3', bands: 'Cat-M1 / NB-IoT incl. B28', band28: true, auCompatible: true, ipv6Notes: 'Direct 4G LPWA successor to 2G-only FMB920.' },
    ],
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0'],
    limitations: ['Verify exact regional order code and IPv6 PDP behavior on target AU carrier.'],
    cellular: '4G LTE Cat-M1 / NB-IoT (Band 28)',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  FMC920: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'TLS / DTLS supported',
    firmwareRef: 'FMC platform firmware',
    supportedAuOperators: ['Verify regional Band 28 variant code before purchase'],
    variants: [],
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0'],
    limitations: ['Regional SKUs differ on Band 28 — confirm exact order code before AU order.'],
    cellular: '4G LTE Cat-1 (SKU-dependent Band 28)',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'],
  },
  FTC961: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    tlsSupport: 'Verify firmware rev',
    firmwareRef: 'FTC high-voltage IP69K platform',
    supportedAuOperators: ['Telstra/Optus/Vodafone (confirm global/APAC Band 28 SKU)'],
    variants: [
      { variantCode: 'FTC961 (Global/APAC Cat-1)', modemModule: 'LTE-FDD Cat-1', bands: 'B1/B3/B5/B7/B8/B20/B28 (10-90V IP69K)', band28: true, auCompatible: true, ipv6Notes: 'Designed for e-mobility, motorcycles & heavy machinery.' },
    ],
    smsCommands: ['Configure via Teltonika Configurator -> <HOST>:5027'],
    limitations: ['Verify exact regional SKU, firmware Codec mode, and distributor stock.'],
    cellular: '4G LTE Cat-1 High-Voltage IP69K (Band 28)',
    completedStages: ['SPECIFICATION_VERIFIED'],
    unverifiedStages: ['CONFIGURATION_VERIFIED', 'SIM_NETWORK_VERIFIED', 'SERVER_PROTOCOL_VERIFIED', 'PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED', 'SUPPLY_UNCONFIRMED'],
  },
};

const EXTRA_AU_CANDIDATES = [
  { id: 'cand-ftm927', brand: 'Teltonika', model: 'FTM927', protocol: 'teltonika', defaultPort: 5027, features: { catM1: true, nb2: true, deadReckoning: true, ble54: true, rcm: true }, imageUrl: null },
  { id: 'cand-fmm920', brand: 'Teltonika', model: 'FMM920', protocol: 'teltonika', defaultPort: 5027, features: { catM1: true, nbIot: true, band28: true }, imageUrl: null },
  { id: 'cand-fmc920', brand: 'Teltonika', model: 'FMC920', protocol: 'teltonika', defaultPort: 5027, features: { cat1: true, compact: true }, imageUrl: null },
  { id: 'cand-ftc961', brand: 'Teltonika', model: 'FTC961', protocol: 'teltonika', defaultPort: 5027, features: { cat1: true, ip69k: true, highVoltage: true }, imageUrl: null },
];

@Injectable()
export class DeviceCompatibilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: GatewayService,
  ) {}

  async listProtocols(filters: { engine?: string; env?: string } = {}) {
    const engineFilter = filters.engine?.trim().toUpperCase();
    const envFilter = filters.env?.trim().toUpperCase();
    return this.prisma.protocolFamily.findMany({
      where:
        engineFilter && ['NATIVE', 'TRACCAR_BRIDGE', 'PENDING'].includes(engineFilter)
          ? { engine: engineFilter as 'NATIVE' | 'TRACCAR_BRIDGE' | 'PENDING' }
          : {},
      include: {
        endpoints: {
          where: {
            isActive: true,
            ...(envFilter && ['PROD', 'DEV'].includes(envFilter)
              ? { environment: envFilter as 'PROD' | 'DEV' }
              : {}),
          },
          orderBy: [{ environment: 'asc' }, { transport: 'asc' }, { port: 'asc' }],
        },
        _count: { select: { models: true } },
      },
      orderBy: [{ engine: 'asc' }, { code: 'asc' }],
    });
  }

  async getProtocol(codeOrAlias: string) {
    const raw = codeOrAlias.trim().toLowerCase();
    const canonical = canonicalizeProtocol(raw);
    const family = await this.prisma.protocolFamily.findFirst({
      where: {
        OR: [
          { code: canonical },
          { code: raw },
          { aliases: { has: raw } },
        ],
      },
      include: {
        endpoints: { where: { isActive: true }, orderBy: [{ environment: 'asc' }, { transport: 'asc' }] },
        models: { orderBy: [{ brand: 'asc' }, { model: 'asc' }] },
      },
    });
    if (!family) throw new NotFoundException(`Protocol family '${codeOrAlias}' not found.`);
    return family;
  }

  async listDeviceModels(filters: {
    brand?: string;
    protocol?: string;
    auBand28?: string;
    lifecycleStatus?: string;
    search?: string;
  } = {}) {
    const canonicalProto = filters.protocol ? canonicalizeProtocol(filters.protocol) : undefined;
    const rows = await this.prisma.gpsDeviceModel.findMany({
      where: {
        ...(filters.brand ? { brand: { contains: filters.brand.trim(), mode: 'insensitive' } } : {}),
        ...(canonicalProto ? { protocol: canonicalProto } : {}),
        ...(filters.auBand28 === 'true'
          ? { auBand28: true }
          : filters.auBand28 === 'false'
            ? { auBand28: false }
            : {}),
        ...(filters.lifecycleStatus
          ? {
              lifecycleStatus: filters.lifecycleStatus.trim().toUpperCase() as
                | 'SPECIFICATION_ONLY'
                | 'SERVER_PROTOCOL_VERIFIED'
                | 'UNVERIFIED_ON_BENCH'
                | 'PILOT_CERTIFIED'
                | 'SUPPLY_UNCONFIRMED'
                | 'END_OF_LIFE',
            }
          : {}),
        ...(filters.search
          ? {
              OR: [
                { brand: { contains: filters.search.trim(), mode: 'insensitive' } },
                { model: { contains: filters.search.trim(), mode: 'insensitive' } },
                { sku: { contains: filters.search.trim(), mode: 'insensitive' } },
                { protocol: { contains: filters.search.trim(), mode: 'insensitive' } },
                { cellular: { contains: filters.search.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        protocolFamily: {
          include: {
            endpoints: { where: { isActive: true }, orderBy: [{ environment: 'asc' }, { transport: 'asc' }] },
          },
        },
      },
      orderBy: [{ brand: 'asc' }, { model: 'asc' }],
    });
    return rows;
  }

  async listSupported(filters: { manufacturer?: string; protocol?: string; feature?: string; search?: string }) {
    const dbModels = await this.prisma.gpsDeviceModel.findMany({
      include: {
        protocolFamily: {
          include: { endpoints: { where: { isActive: true }, orderBy: [{ environment: 'asc' }, { transport: 'asc' }] } },
        },
      },
      orderBy: [{ brand: 'asc' }, { model: 'asc' }],
    });
    const existingNames = new Set(dbModels.map((m) => m.model.toUpperCase()));
    const models = [
      ...dbModels,
      ...EXTRA_AU_CANDIDATES.filter((c) => !existingNames.has(c.model.toUpperCase())),
    ];
    return models
      .map((m) => {
        const meta = COMPAT_META[m.model] ?? {
          transports: ['TCP'],
          recommendedPort: m.defaultPort,
          intervalSec: 30,
          tlsSupport: 'Verify datasheet',
          firmwareRef: 'Verify unit label',
          supportedAuOperators: ['Verify Band 28'],
          variants: [],
          smsCommands: [`Point device to <HOST>:${m.defaultPort}`],
          limitations: ['Confirm cellular band compatibility before deployment.'],
          cellular: '4G LTE',
          completedStages: ['SPECIFICATION_VERIFIED'] as VerificationStage[],
          unverifiedStages: ['PHYSICAL_BENCH_VERIFIED', 'FIELD_VERIFIED'] as VerificationStage[],
        };
        return {
          id: m.id,
          manufacturer: m.brand,
          model: m.model,
          protocol: m.protocol,
          defaultPort: m.defaultPort,
          features: m.features,
          imageUrl: m.imageUrl,
          verificationStatus:
            'lifecycleStatus' in m && m.lifecycleStatus
              ? String(m.lifecycleStatus)
              : meta.completedStages.includes('SERVER_PROTOCOL_VERIFIED')
                ? 'SERVER_PROTOCOL_VERIFIED'
                : 'SPECIFICATION_VERIFIED',
          hardwareStatus:
            'lifecycleStatus' in m && m.lifecycleStatus === 'UNVERIFIED_ON_BENCH'
              ? 'UNVERIFIED_ON_BENCH'
              : meta.unverifiedStages.includes('PHYSICAL_BENCH_VERIFIED')
                ? 'PHYSICAL_BENCH_UNVERIFIED'
                : 'SPECIFICATION_ONLY',
          ...meta,
          ...('cellular' in m && m.cellular ? { cellular: String(m.cellular) } : {}),
          ...('auBand28' in m ? { auBand28: Boolean(m.auBand28) } : {}),
          ...('verificationNote' in m && m.verificationNote ? { verificationNote: String(m.verificationNote) } : {}),
          ...('smsTemplates' in m && Array.isArray(m.smsTemplates) ? { smsCommands: m.smsTemplates as string[] } : {}),
          ...('limitations' in m && Array.isArray(m.limitations) ? { limitations: m.limitations as string[] } : {}),
        };
      })
      .filter((d) => {
        if (filters.manufacturer && !d.manufacturer.toLowerCase().includes(filters.manufacturer.toLowerCase())) return false;
        if (filters.protocol && canonicalizeProtocol(d.protocol) !== canonicalizeProtocol(filters.protocol)) return false;
        if (filters.search) {
          const s = filters.search.toLowerCase();
          if (!`${d.manufacturer} ${d.model} ${d.protocol} ${d.cellular} ${JSON.stringify(d.variants)}`.toLowerCase().includes(s)) return false;
        }
        if (filters.feature) {
          const feats = JSON.stringify(d.features).toLowerCase();
          if (!feats.includes(filters.feature.toLowerCase())) return false;
        }
        return true;
      });
  }

  getMappings() {
    return [
      {
        manufacturer: 'Teltonika',
        models: ['FTM927-Q5AB0', 'FMC130-ME3', 'FMC130-MCIB0', 'FMM920', 'FMC920', 'FMB140', 'FTC961'],
        protocol: 'teltonika',
        decoder: 'NATIVE',
        transport: 'TCP/UDP',
        defaultPort: 5027,
        capabilities: ['GPS', 'IGNITION', 'BATTERY', 'EXT_POWER', 'BLE', 'CODEC_8E', 'IMMOBILIZER', 'CAN_OPTIONAL'],
        verificationStatus: 'SERVER_PROTOCOL_VERIFIED',
        hardwareStatus: 'PHYSICAL_BENCH_UNVERIFIED',
        notes: 'FMC130-ME1 lacks AU Band 28. FMB920 is 2G-only (excluded in AU). FTM927-Q5AB0 is SUPPLY_UNCONFIRMED.',
      },
      {
        manufacturer: 'Concox / Jimi IoT',
        models: ['JM-LL01', 'GT06'],
        protocol: 'gt06',
        decoder: 'NATIVE',
        transport: 'TCP',
        defaultPort: 5023,
        capabilities: ['GPS', 'IGNITION', 'BATTERY', 'ALARM', 'SLEEPING_ASSET_PROFILE'],
        verificationStatus: 'SERVER_PROTOCOL_VERIFIED',
        hardwareStatus: 'PHYSICAL_BENCH_UNVERIFIED',
        notes: 'Use SLEEPING_ASSET profile for battery JM-LL01 trackers. Plaintext TCP requires VPN/private APN.',
      },
      {
        manufacturer: 'JT/T 808 (2013/2019)',
        models: ['JT808 Compatible Terminals'],
        protocol: 'jt808',
        decoder: 'NATIVE',
        transport: 'TCP',
        defaultPort: 5015,
        capabilities: ['GPS', 'ALARM', 'HEARTBEAT', 'REGISTRATION', 'TLV_EXTENSIONS'],
        verificationStatus: 'SERVER_PROTOCOL_VERIFIED',
        hardwareStatus: 'PHYSICAL_BENCH_UNVERIFIED',
        notes: 'Native JT/T 808-2013/2019 adapter registered. Confirm vendor protocol framing on bench before customer rollout.',
      },
      {
        manufacturer: 'OsmAnd / Smartphone',
        models: ['FleetPulse Mobile / OsmAnd HTTP'],
        protocol: 'osmand',
        decoder: 'NATIVE',
        transport: 'HTTP/HTTPS',
        defaultPort: 5055,
        capabilities: ['GPS', 'SPEED', 'ALTITUDE', 'BATTERY', 'TOKEN_AUTH'],
        verificationStatus: 'SERVER_PROTOCOL_VERIFIED',
        hardwareStatus: 'SIMULATED_ONLY',
        notes: 'HTTP ingestion requires GATEWAY_OSMAND_TOKEN in production.',
      },
      {
        manufacturer: 'Queclink',
        models: ['GV75'],
        protocol: 'gl200',
        decoder: 'TRACCAR_BRIDGE',
        transport: 'TCP/UDP',
        defaultPort: 5004,
        capabilities: ['GPS', 'IGNITION', 'IO'],
        verificationStatus: 'SPECIFICATION_VERIFIED',
        hardwareStatus: 'TRACCAR_BRIDGE_UNVERIFIED',
        notes: 'Routed via external Traccar bridge when configured and verified on bench.',
      },
      {
        manufacturer: 'CalAmp',
        models: ['LMU-3030'],
        protocol: 'calamp',
        decoder: 'TRACCAR_BRIDGE',
        transport: 'UDP',
        defaultPort: 5082,
        capabilities: ['GPS', 'IGNITION', 'OBD_OPTIONAL'],
        verificationStatus: 'SPECIFICATION_VERIFIED',
        hardwareStatus: 'TRACCAR_BRIDGE_UNVERIFIED',
        notes: 'CalAmp LM Direct uses UDP port 5082 via external bridge when enabled.',
      },
      {
        manufacturer: 'Ruptela',
        models: ['FM-Eco4'],
        protocol: 'ruptela',
        decoder: 'TRACCAR_BRIDGE',
        transport: 'TCP/UDP',
        defaultPort: 5046,
        capabilities: ['GPS', 'IGNITION', 'FUEL_OPTIONAL', 'CAN_OPTIONAL'],
        verificationStatus: 'SPECIFICATION_VERIFIED',
        hardwareStatus: 'TRACCAR_BRIDGE_UNVERIFIED',
        notes: 'Verify 4G Band 28 variant and external bridge connectivity on bench.',
      },
      {
        manufacturer: 'Naturelink',
        models: ['NL01', 'NL02'],
        protocol: 'naturelink-proprietary',
        decoder: 'UNINTEGRATED',
        transport: 'TCP',
        defaultPort: 5015,
        capabilities: ['GPS', 'ACC_DIN2', 'RELAY_DOUT1', 'FUEL_ANALOG_RS232', '1WIRE_TEMP', 'RFID_IBUTTON', 'BLE5', 'CAMERA_NL01_ONLY', 'CANBUS_NL01_ONLY'],
        verificationStatus: 'UNVERIFIED_ON_BENCH',
        hardwareStatus: 'PENDING_PROTOCOL_CONFIRMATION',
        notes: 'User manuals audited (v1.01, Mar 2025). Official Communication Protocol PDF or physical raw TCP hex capture required before marking verified (JT/T 808 assumed only).',
      },
    ];
  }

  async getConfiguration(modelSlug: string) {
    const all = await this.listSupported({});
    const found = all.find(
      (d) =>
        d.model.toLowerCase() === modelSlug.toLowerCase() ||
        `${d.manufacturer}-${d.model}`.toLowerCase() === modelSlug.toLowerCase() ||
        d.id === modelSlug,
    );
    if (!found) throw new NotFoundException(`Device model '${modelSlug}' not found in compatibility catalog.`);
    return {
      ...found,
      serverHost: process.env.PUBLIC_TELEMETRY_HOST?.trim() || 'gps.fleetpulse.com.au',
      recommendedApns: [
        { carrier: 'Telstra IoT', apn: 'telstra.m2m', note: 'IPv6 Single-Stack from Jul 2026 — verify IPv4v6 APN or native IPv6 server.' },
        { carrier: 'Optus IoT', apn: 'yesinternet', note: 'Confirm M2M IPv4/IPv6 context.' },
        { carrier: 'Vodafone IoT', apn: 'live.vodafone.com', note: 'Metro AU focus.' },
        { carrier: '1NCE', apn: 'iot.1nce.net', note: 'Global flat-rate roaming pilot SIM.' },
      ],
    };
  }

  async getDeviceModelConfig(idOrModel: string) {
    const model = await this.prisma.gpsDeviceModel.findFirst({
      where: {
        OR: [{ id: idOrModel }, { model: { equals: idOrModel, mode: 'insensitive' } }],
      },
      include: {
        manufacturer: { select: { name: true, supportEmail: true, websiteUrl: true } },
        protocolFamily: {
          include: {
            endpoints: { where: { isActive: true }, orderBy: [{ environment: 'asc' }, { port: 'asc' }] },
          },
        },
      },
    });
    if (!model) {
      throw new NotFoundException(`Device model '${idOrModel}' not found.`);
    }
    const prodEndpoint =
      model.protocolFamily?.endpoints.find((e) => e.environment === 'PROD' && e.transport === model.protocolFamily?.defaultTransport) ??
      model.protocolFamily?.endpoints.find((e) => e.environment === 'PROD') ??
      null;
    const listenerPort = this.gateway.adapterRegistry.getInternalListenerPort(model.protocol);
    const defaultServerHost =
      model.defaultServerHost?.trim() ||
      prodEndpoint?.host ||
      process.env.PUBLIC_TELEMETRY_HOST?.trim() ||
      'gps.fleetpulse.com.au';
    const defaultServerPort = listenerPort ?? prodEndpoint?.port ?? model.defaultPort;
    const smsTemplates = Array.isArray(model.smsTemplates) ? model.smsTemplates : [];
    const fallbackCommands: Array<{ label: string; command: string; description: string }> =
      model.protocol.toLowerCase() === 'teltonika'
        ? [
            { label: 'Set APN', command: '  setparam 2001:[APN]', description: 'Configures cellular APN (e.g. telstra.iot).' },
            { label: 'Set Server Host & Port', command: '  setparam 2004:[HOST];2005:[PORT];2006:0', description: 'Points tracker to FleetPulse TCP listener (0 = TCP).' },
            { label: 'Set 10s Reporting', command: '  setparam 10050:10;10051:10;10052:10', description: '10-second live verification interval.' },
            { label: 'Check Status', command: '  getstatus', description: 'Checks GPRS/GNSS connection state.' },
          ]
        : model.protocol.toLowerCase() === 'gt06'
          ? [
              { label: 'Set Server Host & Port', command: 'SERVER,1,[HOST],[PORT],0#', description: 'Configures domain/host over TCP.' },
              { label: 'Set APN', command: 'APN,[APN]#', description: 'Configures cellular APN.' },
              { label: 'Check Status', command: 'STATUS#', description: 'Checks GSM/GPS/server status.' },
            ]
          : [];
    const rawCommands = smsTemplates.length > 0 ? smsTemplates : fallbackCommands;
    const smsCommands = rawCommands.map((entry: unknown) => {
      if (typeof entry === 'string') {
        return { label: 'Command', command: entry, description: '' };
      }
      const obj = entry as { label?: string; command?: string; text?: string; description?: string; note?: string };
      return {
        label: obj.label ?? 'Command',
        command: obj.command ?? obj.text ?? '',
        description: obj.description ?? obj.note ?? '',
      };
    }).filter((c) => Boolean(c.command));

    const smsNote =
      smsCommands.length === 0
        ? model.brand.toLowerCase().includes('naturelink')
          ? 'Official Naturelink NL01/NL02 User Manual v1.01 does not publish SMS command syntax. Use NCT over Micro-USB or request the Naturelink Protocol PDF.'
          : 'No verified SMS command templates configured for this model.'
        : null;

    return {
      id: model.id,
      manufacturer: model.manufacturer?.name ?? model.brand,
      modelName: model.model,
      protocolType: model.protocol,
      transport: model.protocolFamily?.defaultTransport ?? 'TCP',
      defaultServerHost,
      defaultServerPort,
      prodPort: prodEndpoint?.port ?? model.defaultPort,
      internalListenerPort: listenerPort,
      supportedSensors: model.supportedSensors ?? [],
      smsCommands,
      smsNote,
      wiringDiagram: model.wiringDiagram,
      lifecycleStatus: model.lifecycleStatus,
      auBand28: model.auBand28,
    };
  }
}

@Roles('SUPER_ADMIN', 'RESELLER')
@Controller('api/device-compatibility')
export class DeviceCompatibilityController {
  constructor(private readonly service: DeviceCompatibilityService) {}

  @Get('supported-devices')
  supported(
    @Query('manufacturer') manufacturer?: string,
    @Query('protocol') protocol?: string,
    @Query('feature') feature?: string,
    @Query('search') search?: string,
  ) {
    return this.service.listSupported({ manufacturer, protocol, feature, search });
  }

  @Get('mappings')
  mappings() {
    return this.service.getMappings();
  }

  @Get(':model/configuration')
  config(@Param('model') model: string) {
    return this.service.getConfiguration(model);
  }
}

@Roles('SUPER_ADMIN', 'RESELLER')
@Controller('api/protocols')
export class ProtocolsController {
  constructor(private readonly service: DeviceCompatibilityService) {}

  @Get()
  list(@Query('engine') engine?: string, @Query('env') env?: string) {
    return this.service.listProtocols({ engine, env });
  }

  @Get(':code')
  detail(@Param('code') code: string) {
    return this.service.getProtocol(code);
  }
}

@Roles('SUPER_ADMIN', 'RESELLER')
@Controller('api/device-models')
export class DeviceModelsController {
  constructor(private readonly service: DeviceCompatibilityService) {}

  @Get()
  list(
    @Query('brand') brand?: string,
    @Query('protocol') protocol?: string,
    @Query('auBand28') auBand28?: string,
    @Query('lifecycleStatus') lifecycleStatus?: string,
    @Query('search') search?: string,
  ) {
    return this.service.listDeviceModels({ brand, protocol, auBand28, lifecycleStatus, search });
  }

  @Get(':id/config')
  modelConfig(@Param('id') id: string) {
    return this.service.getDeviceModelConfig(id);
  }
}

@Module({
  imports: [GatewayModule],
  controllers: [
    DeviceCompatibilityController,
    ProtocolsController,
    DeviceModelsController,
    AdminRegistryController,
  ],
  providers: [DeviceCompatibilityService],
  exports: [DeviceCompatibilityService],
})
export class DeviceCompatibilityModule {}
