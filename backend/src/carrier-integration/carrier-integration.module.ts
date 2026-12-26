import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';

export interface CarrierResult<T> {
  mode: 'LIVE' | 'MOCK';
  liveConnected: boolean;
  carrier: string;
  message: string;
  data: T;
}

export interface CarrierProvider {
  readonly code: string;
  readonly name: string;
  isConfigured(): boolean;
  getSimStatus(iccid: string): Promise<CarrierResult<{ iccid: string; status: string; networkRegistered: boolean }>>;
  getDataUsage(iccid: string): Promise<CarrierResult<{ iccid: string; usedMb: number; limitMb: number; updatedAt: string }>>;
  suspendSim(iccid: string): Promise<CarrierResult<{ iccid: string; status: string }>>;
  activateSim(iccid: string): Promise<CarrierResult<{ iccid: string; status: string }>>;
  changeDataPlan(iccid: string, newLimitMb: number): Promise<CarrierResult<{ iccid: string; limitMb: number }>>;
  getCoverageSummary(): Promise<CarrierResult<{ country: string; technologies: string[]; coverageNote: string; ruralRating: string }>>;
}

function makeMockAdapter(meta: {
  code: string;
  name: string;
  envKey: string;
  technologies: string[];
  coverageNote: string;
  ruralRating: string;
}): CarrierProvider {
  const configured = () => Boolean(process.env[meta.envKey]?.trim());
  const note = (action: string) =>
    configured()
      ? `${meta.name} API key detected, using safe local adapter stub pending carrier sandbox activation (${action}).`
      : `${meta.name} credentials (${meta.envKey}) not configured — returning explicit MOCK result (${action}).`;

  return {
    code: meta.code,
    name: meta.name,
    isConfigured: configured,
    getSimStatus(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        liveConnected: false,
        carrier: meta.name,
        message: note('getSimStatus'),
        data: { iccid, status: 'ACTIVE', networkRegistered: true },
      });
    },
    getDataUsage(iccid) {
      const seed = iccid.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
      return Promise.resolve({
        mode: 'MOCK',
        liveConnected: false,
        carrier: meta.name,
        message: note('getDataUsage'),
        data: {
          iccid,
          usedMb: Number((85 + (seed % 340)).toFixed(1)),
          limitMb: 500,
          updatedAt: new Date().toISOString(),
        },
      });
    },
    suspendSim(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        liveConnected: false,
        carrier: meta.name,
        message: note('suspendSim'),
        data: { iccid, status: 'SUSPENDED' },
      });
    },
    activateSim(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        liveConnected: false,
        carrier: meta.name,
        message: note('activateSim'),
        data: { iccid, status: 'ACTIVE' },
      });
    },
    changeDataPlan(iccid, newLimitMb) {
      return Promise.resolve({
        mode: 'MOCK',
        liveConnected: false,
        carrier: meta.name,
        message: note('changeDataPlan'),
        data: { iccid, limitMb: newLimitMb },
      });
    },
    getCoverageSummary() {
      return Promise.resolve({
        mode: 'MOCK',
        liveConnected: false,
        carrier: meta.name,
        message: note('getCoverageSummary'),
        data: {
          country: 'AU',
          technologies: meta.technologies,
          coverageNote: meta.coverageNote,
          ruralRating: meta.ruralRating,
        },
      });
    },
  };
}

export const TelstraIoTAdapter = makeMockAdapter({
  code: 'TELSTRA_IOT',
  name: 'Telstra IoT',
  envKey: 'TELSTRA_IOT_API_KEY',
  technologies: ['LTE-M', 'NB-IoT', '4G LTE Cat-1'],
  coverageNote: 'Broadest regional, mining, and outback AU coverage (Band 28 / 700 MHz).',
  ruralRating: 'EXCELLENT',
});

export const OptusIoTAdapter = makeMockAdapter({
  code: 'OPTUS_IOT',
  name: 'Optus IoT',
  envKey: 'OPTUS_IOT_API_KEY',
  technologies: ['LTE-M', '4G LTE Cat-1'],
  coverageNote: 'Strong metro and interstate highway corridor redundancy.',
  ruralRating: 'GOOD',
});

export const VodafoneIoTAdapter = makeMockAdapter({
  code: 'VODAFONE_IOT',
  name: 'Vodafone IoT',
  envKey: 'VODAFONE_IOT_API_KEY',
  technologies: ['NB-IoT', '4G LTE Cat-1'],
  coverageNote: 'Cost-effective metro Sydney, Melbourne, and Brisbane fleet deployments.',
  ruralRating: 'METRO_FOCUSED',
});

export const MockCarrierAdapter = makeMockAdapter({
  code: '1NCE',
  name: '1NCE',
  envKey: 'ONCE_IOT_API_KEY',
  technologies: ['Multi-IMSI', 'LTE-M', 'NB-IoT', '4G LTE Cat-1'],
  coverageNote: 'Global flat-rate roaming SIM across 170+ countries (dev/pilot default).',
  ruralRating: 'MULTI_CARRIER',
});

@Injectable()
export class CarrierIntegrationService {
  private readonly providers: CarrierProvider[] = [
    TelstraIoTAdapter,
    OptusIoTAdapter,
    VodafoneIoTAdapter,
    MockCarrierAdapter,
  ];

  resolveProvider(codeOrName: string): CarrierProvider {
    const norm = codeOrName.trim().toUpperCase();
    return (
      this.providers.find(
        (p) => p.code === norm || p.name.toUpperCase() === norm || norm.includes(p.name.split(' ')[0].toUpperCase()),
      ) ?? MockCarrierAdapter
    );
  }

  listProviders() {
    return this.providers.map((p) => ({
      code: p.code,
      name: p.name,
      mode: 'MOCK' as const,
      credentialsPresent: p.isConfigured(),
    }));
  }

  getSimStatus(carrier: string, iccid: string) {
    return this.resolveProvider(carrier).getSimStatus(iccid);
  }

  getDataUsage(carrier: string, iccid: string) {
    return this.resolveProvider(carrier).getDataUsage(iccid);
  }

  suspendSim(carrier: string, iccid: string) {
    return this.resolveProvider(carrier).suspendSim(iccid);
  }

  activateSim(carrier: string, iccid: string) {
    return this.resolveProvider(carrier).activateSim(iccid);
  }

  changeDataPlan(carrier: string, iccid: string, newLimitMb: number) {
    return this.resolveProvider(carrier).changeDataPlan(iccid, newLimitMb);
  }

  getCoverageSummary(carrier: string) {
    return this.resolveProvider(carrier).getCoverageSummary();
  }
}

@Controller('api/carriers')
export class CarrierIntegrationController {
  constructor(private readonly service: CarrierIntegrationService) {}

  @Get('status')
  status() {
    return {
      note: 'All carrier adapters operate safely in MOCK mode until live carrier M2M API credentials are provisioned.',
      providers: this.service.listProviders(),
    };
  }

  @Get(':code/coverage')
  coverage(@Param('code') code: string) {
    return this.service.getCoverageSummary(code);
  }

  @Get(':code/sim/:iccid/status')
  async simStatus(@Param('code') code: string, @Param('iccid') iccid: string) {
    const [status, usage] = await Promise.all([
      this.service.getSimStatus(code, iccid),
      this.service.getDataUsage(code, iccid),
    ]);
    return { status, usage };
  }
}

@Module({
  controllers: [CarrierIntegrationController],
  providers: [CarrierIntegrationService],
  exports: [CarrierIntegrationService],
})
export class CarrierIntegrationModule {}
