import { Injectable } from '@nestjs/common';

export interface ServerEndpointInfo {
  host: string;
  tcpPort: number;
  udpPort: number;
  protocol: string;
  ipv6: string | null;
  displayUrl: string;
  nativeDevPort: number | null;
  note: string;
}

const PROTOCOL_PORTS: Record<string, { tcp: number; udp: number; nativeDev: number | null }> = {
  teltonika: { tcp: 5027, udp: 5027, nativeDev: 6027 },
  concox: { tcp: 5023, udp: 5023, nativeDev: 6023 },
  gt06: { tcp: 5023, udp: 5023, nativeDev: 6023 },
  osmand: { tcp: 5055, udp: 5055, nativeDev: 3011 },
  queclink: { tcp: 5004, udp: 5004, nativeDev: null },
  calamp: { tcp: 5082, udp: 5082, nativeDev: null },
  ruptela: { tcp: 5046, udp: 5046, nativeDev: null },
};

@Injectable()
export class ServerAddressService {
  computeEndpoint(protocol?: string | null, portOverride?: number | null): ServerEndpointInfo {
    const key = (protocol ?? 'teltonika').trim().toLowerCase();
    const mapped = PROTOCOL_PORTS[key] ?? PROTOCOL_PORTS.teltonika;
    const tcpPort = portOverride && Number.isFinite(portOverride) && portOverride > 0 ? portOverride : mapped.tcp;
    const host = (process.env.PUBLIC_TELEMETRY_HOST ?? 'gps.fleetpulse.com.au').trim();
    const ipv6 = process.env.PUBLIC_TELEMETRY_IPV6?.trim() || null;

    return {
      host,
      tcpPort,
      udpPort: mapped.udp,
      protocol: key,
      ipv6,
      displayUrl: `${host} : ${tcpPort} (TCP)`,
      nativeDevPort: mapped.nativeDev,
      note:
        mapped.nativeDev !== null
          ? 'Point tracker directly to this host/port (native FleetPulse gateway).'
          : 'Legacy bridge protocol — verify active upstream listener before field commissioning.',
    };
  }
}
