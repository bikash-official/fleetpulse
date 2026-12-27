import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ServerEndpointInfo {
  host: string;
  tcpPort: number;
  udpPort: number;
  protocol: string;
  transport: 'TCP' | 'UDP' | 'HTTP' | 'HTTPS';
  ipv6: string | null;
  displayUrl: string;
  nativeDevPort: number | null;
  engine?: 'NATIVE' | 'TRACCAR_BRIDGE' | 'PENDING';
  note: string;
}

const PROTOCOL_ALIASES: Record<string, string> = {
  concox: 'gt06',
  queclink: 'gl200',
  huabao: 'jt808',
  'jt/t808': 'jt808',
  'fp-http': 'osmand',
  lmdirect: 'calamp',
  sinotrack: 'h02',
  coban: 'gps103',
  tk103: 'gps103',
  galileosky: 'galileo',
  topflytech: 't800x',
  tk911: 'watch',
};

const PROTOCOL_PORTS: Record<string, { tcp: number; udp: number; transport: 'TCP' | 'UDP' | 'HTTP'; nativeDev: number | null }> = {
  teltonika: { tcp: 5027, udp: 5027, transport: 'TCP', nativeDev: 6027 },
  gt06: { tcp: 5023, udp: 5023, transport: 'TCP', nativeDev: 6023 },
  osmand: { tcp: 5055, udp: 5055, transport: 'HTTP', nativeDev: 3011 },
  jt808: { tcp: 5015, udp: 5015, transport: 'TCP', nativeDev: 6015 },
  gl200: { tcp: 5004, udp: 5004, transport: 'TCP', nativeDev: null },
  // Traccar 6.18.1 verified default: CalAmp LM Direct is UDP-only on 5082 (NOT H02 port 5013).
  calamp: { tcp: 5082, udp: 5082, transport: 'UDP', nativeDev: null },
  ruptela: { tcp: 5046, udp: 5046, transport: 'TCP', nativeDev: null },
  meitrack: { tcp: 5020, udp: 5020, transport: 'TCP', nativeDev: null },
  h02: { tcp: 5013, udp: 5013, transport: 'TCP', nativeDev: null },
  gps103: { tcp: 5001, udp: 5001, transport: 'TCP', nativeDev: null },
  suntech: { tcp: 5011, udp: 5011, transport: 'TCP', nativeDev: null },
  galileo: { tcp: 5034, udp: 5034, transport: 'TCP', nativeDev: null },
  t800x: { tcp: 5094, udp: 5094, transport: 'TCP', nativeDev: null },
  eelink: { tcp: 5064, udp: 5064, transport: 'TCP', nativeDev: null },
  watch: { tcp: 5093, udp: 5093, transport: 'TCP', nativeDev: null },
};

export function canonicalizeProtocol(raw?: string | null): string {
  const lower = (raw ?? 'teltonika').trim().toLowerCase();
  return PROTOCOL_ALIASES[lower] ?? lower;
}

@Injectable()
export class ServerAddressService {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  computeEndpoint(protocol?: string | null, portOverride?: number | null): ServerEndpointInfo {
    const key = canonicalizeProtocol(protocol);
    const mapped = PROTOCOL_PORTS[key] ?? PROTOCOL_PORTS.teltonika;
    const tcpPort = portOverride && Number.isFinite(portOverride) && portOverride > 0 ? portOverride : mapped.tcp;
    const host = process.env.PUBLIC_TELEMETRY_HOST?.trim() || 'gps.fleetpulse.com.au';
    const ipv6 = process.env.PUBLIC_TELEMETRY_IPV6?.trim() || null;

    return {
      host,
      tcpPort,
      udpPort: portOverride && Number.isFinite(portOverride) && portOverride > 0 ? portOverride : mapped.udp,
      protocol: key,
      transport: mapped.transport,
      ipv6,
      displayUrl: `${host} : ${tcpPort} (${mapped.transport})`,
      nativeDevPort: mapped.nativeDev,
      engine: mapped.nativeDev !== null ? 'NATIVE' : 'TRACCAR_BRIDGE',
      note:
        mapped.nativeDev !== null
          ? 'Point tracker directly to this host/port (native FleetPulse gateway).'
          : 'Upstream bridge protocol — verify active listener before field commissioning.',
    };
  }

  /**
   * Resolves ingestion endpoint dynamically from ProtocolFamily + IngestionEndpoint in PostgreSQL,
   * falling back to computeEndpoint() only when DB rows are absent or in pure unit tests.
   */
  async resolveEndpoint(protocol?: string | null, portOverride?: number | null): Promise<ServerEndpointInfo> {
    const raw = (protocol ?? 'teltonika').trim().toLowerCase();
    const key = canonicalizeProtocol(raw);
    if (!this.prisma || typeof this.prisma.protocolFamily?.findFirst !== 'function') {
      return this.computeEndpoint(key, portOverride);
    }

    const family = await this.prisma.protocolFamily.findFirst({
      where: {
        OR: [{ code: key }, { code: raw }, { aliases: { has: raw } }],
      },
      include: { endpoints: { where: { isActive: true } } },
    });
    if (!family) {
      return this.computeEndpoint(key, portOverride);
    }

    const prodEp =
      family.endpoints.find((e) => e.environment === 'PROD' && e.transport === family.defaultTransport) ??
      family.endpoints.find((e) => e.environment === 'PROD');
    const devEp = family.endpoints.find((e) => e.environment === 'DEV');

    const transport = (prodEp?.transport ?? family.defaultTransport) as 'TCP' | 'UDP' | 'HTTP' | 'HTTPS';
    const port =
      portOverride && Number.isFinite(portOverride) && portOverride > 0
        ? portOverride
        : (prodEp?.port ?? family.defaultPort);
    const host = process.env.PUBLIC_TELEMETRY_HOST?.trim() || prodEp?.host || 'gps.fleetpulse.com.au';
    const ipv6 = process.env.PUBLIC_TELEMETRY_IPV6?.trim() || null;

    return {
      host,
      tcpPort: port,
      udpPort: family.endpoints.find((e) => e.environment === 'PROD' && e.transport === 'UDP')?.port ?? port,
      protocol: family.code,
      transport,
      ipv6,
      displayUrl: `${host} : ${port} (${transport})`,
      nativeDevPort: devEp?.port ?? null,
      engine: family.engine,
      note:
        prodEp?.notes ??
        (family.engine === 'NATIVE'
          ? 'Point tracker directly to this host/port (native FleetPulse gateway).'
          : 'Upstream bridge protocol — verify active listener before field commissioning.'),
    };
  }
}
