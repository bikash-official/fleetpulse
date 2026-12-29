import { Injectable } from '@nestjs/common';
import { ConcoxGt06Adapter } from './concox-gt06.adapter.js';
import type { ProtocolAdapter } from './protocol-adapter.types.js';
import { Jt808Adapter } from './protocols/jt808/jt808.adapter.js';
import { TeltonikaCodec8Adapter } from './teltonika-codec8.adapter.js';

export interface RegisteredDecoderInfo {
  key: string;
  engine: 'NATIVE' | 'TRACCAR_BRIDGE';
  transport: 'TCP' | 'UDP' | 'HTTP' | 'HTTPS';
  defaultPublicPort: number;
  defaultInternalPort: number | null;
  supportedModels: readonly string[];
  aliases: readonly string[];
  packetFormat: string;
  authMethod: string;
  active: boolean;
}

/** Known bridge-enabled Traccar ports (verified in deploy/traccar.dev.xml). */
export const TRACCAR_BRIDGE_DECODERS: Readonly<Record<string, { port: number; transport: 'TCP' | 'UDP' }>> = {
  jt808: { port: 5015, transport: 'TCP' },
  h02: { port: 5013, transport: 'TCP' },
  gl200: { port: 5004, transport: 'TCP' },
  ruptela: { port: 5046, transport: 'TCP' },
  meitrack: { port: 5020, transport: 'TCP' },
  gps103: { port: 5001, transport: 'TCP' },
  suntech: { port: 5011, transport: 'TCP' },
  galileo: { port: 5034, transport: 'TCP' },
  t800x: { port: 5094, transport: 'TCP' },
  eelink: { port: 5064, transport: 'TCP' },
  watch: { port: 5093, transport: 'TCP' },
  calamp: { port: 5082, transport: 'UDP' },
};

const BUILTIN_METADATA: Readonly<
  Record<
    string,
    { aliases: string[]; packetFormat: string; authMethod: string; internalPortEnv: string; defaultInternalPort: number }
  >
> = {
  teltonika: {
    aliases: [],
    packetFormat: 'Codec 8 / 8E binary (CRC-16/IBM)',
    authMethod: 'IMEI_HANDSHAKE',
    internalPortEnv: 'GATEWAY_TELTONIKA_PORT',
    defaultInternalPort: 6027,
  },
  gt06: {
    aliases: ['concox'],
    packetFormat: 'GT06 binary 0x7878/0x7979 (CRC-ITU)',
    authMethod: 'IMEI_HANDSHAKE',
    internalPortEnv: 'GATEWAY_GT06_PORT',
    defaultInternalPort: 6023,
  },
  jt808: {
    aliases: ['huabao', 'jt/t808'],
    packetFormat: 'JT/T 808-2013/2019 0x7e…0x7e (XOR-8)',
    authMethod: 'REG_AUTH_CODE',
    internalPortEnv: 'GATEWAY_JT808_PORT',
    defaultInternalPort: 6015,
  },
};

/**
 * Dynamic plugin/adapter registry for FleetPulse GPS protocol decoders.
 * Add future protocols by implementing `ProtocolAdapter` and calling `register()`.
 * Listeners remain shared per protocol family (never 1 TCP port per device).
 */
@Injectable()
export class ProtocolAdapterRegistry {
  private readonly adapters = new Map<string, ProtocolAdapter>();
  private readonly aliases = new Map<string, string>();
  private readonly meta = new Map<
    string,
    { aliases: string[]; packetFormat: string; authMethod: string; internalPortEnv?: string; defaultInternalPort?: number }
  >();

  constructor() {
    this.register(new TeltonikaCodec8Adapter(), BUILTIN_METADATA.teltonika);
    this.register(new ConcoxGt06Adapter(), BUILTIN_METADATA.gt06);
    this.register(new Jt808Adapter(), BUILTIN_METADATA.jt808);
  }

  register(
    adapter: ProtocolAdapter,
    metadata?: {
      aliases?: string[];
      packetFormat?: string;
      authMethod?: string;
      internalPortEnv?: string;
      defaultInternalPort?: number;
    },
  ): void {
    const key = adapter.name.trim().toLowerCase();
    this.adapters.set(key, adapter);
    const aliasList = (metadata?.aliases ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean);
    for (const alias of aliasList) {
      this.aliases.set(alias, key);
    }
    this.meta.set(key, {
      aliases: aliasList,
      packetFormat: metadata?.packetFormat ?? 'Custom binary',
      authMethod: metadata?.authMethod ?? 'IMEI_HANDSHAKE',
      internalPortEnv: metadata?.internalPortEnv,
      defaultInternalPort: metadata?.defaultInternalPort,
    });
  }

  resolve(codeOrAlias: string): ProtocolAdapter | null {
    const norm = codeOrAlias.trim().toLowerCase();
    const direct = this.adapters.get(norm);
    if (direct) return direct;
    const target = this.aliases.get(norm);
    return target ? (this.adapters.get(target) ?? null) : null;
  }

  listAdapters(): ProtocolAdapter[] {
    return Array.from(this.adapters.values());
  }

  getInternalListenerPort(codeOrAlias: string): number | null {
    const adapter = this.resolve(codeOrAlias);
    if (adapter) {
      const key = adapter.name.toLowerCase();
      const m = this.meta.get(key);
      if (m?.internalPortEnv) {
        const raw = Number(process.env[m.internalPortEnv] ?? (key === 'gt06' ? process.env.GATEWAY_CONCOX_PORT : undefined));
        if (Number.isInteger(raw) && raw >= 1 && raw <= 65535) return raw;
      }
      return m?.defaultInternalPort ?? adapter.defaultPort;
    }
    const norm = codeOrAlias.trim().toLowerCase();
    if (norm === 'osmand' || norm === 'fp-http') {
      return Number(process.env.PORT ?? 3011);
    }
    return null;
  }

  hasDecoder(codeOrAlias: string): { supported: boolean; engine: 'NATIVE' | 'TRACCAR_BRIDGE' | 'NONE'; adapterKey: string | null } {
    const norm = codeOrAlias.trim().toLowerCase();
    if (norm === 'osmand' || norm === 'fp-http') {
      return { supported: true, engine: 'NATIVE', adapterKey: 'osmand' };
    }
    const native = this.resolve(norm);
    if (native) {
      return { supported: true, engine: 'NATIVE', adapterKey: native.name };
    }
    if (Object.hasOwn(TRACCAR_BRIDGE_DECODERS, norm)) {
      return { supported: true, engine: 'TRACCAR_BRIDGE', adapterKey: norm };
    }
    return { supported: false, engine: 'NONE', adapterKey: null };
  }

  listRegisteredDecoders(): RegisteredDecoderInfo[] {
    const items: RegisteredDecoderInfo[] = [];
    for (const [key, adapter] of this.adapters.entries()) {
      const m = this.meta.get(key);
      items.push({
        key,
        engine: 'NATIVE',
        transport: adapter.transport,
        defaultPublicPort: adapter.defaultPort,
        defaultInternalPort: this.getInternalListenerPort(key),
        supportedModels: adapter.supportedModels,
        aliases: m?.aliases ?? [],
        packetFormat: m?.packetFormat ?? 'Binary',
        authMethod: m?.authMethod ?? 'IMEI_HANDSHAKE',
        active: true,
      });
    }
    items.push({
      key: 'osmand',
      engine: 'NATIVE',
      transport: 'HTTP',
      defaultPublicPort: 5055,
      defaultInternalPort: Number(process.env.PORT ?? 3011),
      supportedModels: ['HTTP Trackers', 'FleetPulse Mobile', 'OsmAnd Protocol'],
      aliases: ['fp-http'],
      packetFormat: 'HTTP Query / JSON v1',
      authMethod: 'TOKEN_HEADER',
      active: true,
    });
    for (const [key, info] of Object.entries(TRACCAR_BRIDGE_DECODERS)) {
      if (this.adapters.has(key)) continue;
      items.push({
        key,
        engine: 'TRACCAR_BRIDGE',
        transport: info.transport,
        defaultPublicPort: info.port,
        defaultInternalPort: null,
        supportedModels: ['Requires external Traccar bridge verification'],
        aliases: [],
        packetFormat: 'Delegated to external bridge',
        authMethod: 'BRIDGE_MANAGED',
        active: false,
      });
    }
    return items;
  }
}
