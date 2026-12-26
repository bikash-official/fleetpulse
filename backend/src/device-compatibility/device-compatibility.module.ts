import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

interface DeviceCompatMeta {
  transports: string[];
  recommendedPort: number;
  intervalSec: number;
  smsCommands: string[];
  limitations: string[];
  cellular: string;
}

const COMPAT_META: Record<string, DeviceCompatMeta> = {
  FMB920: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0', '  getver', '  ggps'],
    limitations: ['2G-only hardware — NOT usable on Australia 4G-only networks after 2024 shutdown. Use FMC130/FMB140-4G for AU.'],
    cellular: '2G GSM (Legacy / NP-IN only)',
  },
  FMB140: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0', '  lvcangetinfo'],
    limitations: ['Requires CAN adapter wiring per vehicle make; verify 4G variant for AU deployment.'],
    cellular: '4G LTE Cat-1 / 2G fallback',
  },
  FMC130: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5027,
    intervalSec: 30,
    smsCommands: ['  setparam 2001:<APN>;2004:<HOST>;2005:5027;2006:0', '  getinfo'],
    limitations: ['Primary recommended AU tracker; supports 4G B28 (700 MHz).'],
    cellular: '4G LTE Cat-1 (AU Band 28)',
  },
  'JM-LL01': {
    transports: ['TCP'],
    recommendedPort: 5023,
    intervalSec: 60,
    smsCommands: ['APN,<APN>#', 'SERVER,1,<HOST>,5023,0#', 'TIMER,60,300#'],
    limitations: ['Magnetic battery asset tracker; deep-sleep interval affects heartbeat window.'],
    cellular: '4G LTE Cat-M1 / NB-IoT',
  },
  GT06: {
    transports: ['TCP'],
    recommendedPort: 5023,
    intervalSec: 30,
    smsCommands: ['APN,<APN>#', 'SERVER,1,<HOST>,5023,0#', 'TIMER,30,120#'],
    limitations: ['Legacy 2G GT06 variants deprecated in AU; confirm 4G clone firmware revision before purchase.'],
    cellular: '2G/4G variant dependent',
  },
  GV75: {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5004,
    intervalSec: 30,
    smsCommands: ['AT+GTFRI=gv75,1,1,0,0,0000,0000,30,30,30,30,1F,0,0,0,0,0,0,0,0001$'],
    limitations: ['IP67 waterproof marine/motorcycle unit; routed via Traccar bridge port 5004.'],
    cellular: '4G LTE Cat-1 / 3G',
  },
  'LMU-3030': {
    transports: ['UDP', 'TCP'],
    recommendedPort: 5013,
    intervalSec: 30,
    smsCommands: ['Configure via CalAmp PULS / LM Direct tool pointing to <HOST>:5013'],
    limitations: ['OBD-II plug-and-play; routed via Traccar bridge port 5013.'],
    cellular: '4G LTE Cat-M1',
  },
  'FM-Eco4': {
    transports: ['TCP', 'UDP'],
    recommendedPort: 5046,
    intervalSec: 30,
    smsCommands: ['Configure via Ruptela Device Center pointing to <HOST>:5046'],
    limitations: ['Standard fleet tracker; verify Band 28 firmware for rural AU.'],
    cellular: '4G LTE Cat-1 / 2G fallback',
  },
};

@Injectable()
export class DeviceCompatibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async listSupported(filters: { manufacturer?: string; protocol?: string; feature?: string; search?: string }) {
    const models = await this.prisma.gpsDeviceModel.findMany({ orderBy: [{ brand: 'asc' }, { model: 'asc' }] });
    return models
      .map((m) => {
        const meta = COMPAT_META[m.model] ?? {
          transports: ['TCP'],
          recommendedPort: m.defaultPort,
          intervalSec: 30,
          smsCommands: [`Point device to <HOST>:${m.defaultPort}`],
          limitations: ['Confirm cellular band compatibility before deployment.'],
          cellular: '4G LTE',
        };
        return {
          id: m.id,
          manufacturer: m.brand,
          model: m.model,
          protocol: m.protocol,
          defaultPort: m.defaultPort,
          features: m.features,
          imageUrl: m.imageUrl,
          verificationStatus: m.protocol === 'teltonika' || m.protocol === 'concox' ? 'SIMULATOR_TESTED' : 'BRIDGE_SUPPORTED',
          hardwareStatus: 'UNVERIFIED_ON_BENCH',
          ...meta,
        };
      })
      .filter((d) => {
        if (filters.manufacturer && !d.manufacturer.toLowerCase().includes(filters.manufacturer.toLowerCase())) return false;
        if (filters.protocol && d.protocol.toLowerCase() !== filters.protocol.toLowerCase()) return false;
        if (filters.search) {
          const s = filters.search.toLowerCase();
          if (!`${d.manufacturer} ${d.model} ${d.protocol} ${d.cellular}`.toLowerCase().includes(s)) return false;
        }
        if (filters.feature) {
          const feats = JSON.stringify(d.features).toLowerCase();
          if (!feats.includes(filters.feature.toLowerCase())) return false;
        }
        return true;
      });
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
      serverHost: process.env.PUBLIC_TELEMETRY_HOST ?? '{{PUBLIC_HOST}}',
      recommendedApns: [
        { carrier: 'Telstra IoT', apn: 'telstra.m2m' },
        { carrier: 'Optus IoT', apn: 'yesinternet' },
        { carrier: 'Vodafone IoT', apn: 'live.vodafone.com' },
        { carrier: '1NCE', apn: 'iot.1nce.net' },
      ],
    };
  }
}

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

  @Get(':model/configuration')
  config(@Param('model') model: string) {
    return this.service.getConfiguration(model);
  }
}

@Module({
  controllers: [DeviceCompatibilityController],
  providers: [DeviceCompatibilityService],
  exports: [DeviceCompatibilityService],
})
export class DeviceCompatibilityModule {}
