import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';

export interface CarrierResult<T> {
  mode: 'LIVE' | 'MOCK';
  executionMode: 'LIVE' | 'MOCK';
  liveConnected: boolean;
  providerExecuted: boolean;
  carrierReportedStatus: string | null;
  carrier: string;
  message: string;
  data: T;
}

export interface CarrierProvider {
  readonly code: string;
  readonly name: string;
  readonly envKey: string;
  readonly prerequisites: string[];
  isConfigured(): boolean;
  getSimStatus(iccid: string): Promise<CarrierResult<{ iccid: string; status: string | null; networkRegistered: boolean | null }>>;
  getDataUsage(iccid: string): Promise<CarrierResult<{ iccid: string; usedMb: number | null; limitMb: number | null; updatedAt: string }>>;
  suspendSim(iccid: string): Promise<CarrierResult<{ iccid: string; desiredStatus: string; providerActionCompleted: boolean }>>;
  activateSim(iccid: string): Promise<CarrierResult<{ iccid: string; desiredStatus: string; providerActionCompleted: boolean }>>;
  changeDataPlan(iccid: string, newLimitMb: number): Promise<CarrierResult<{ iccid: string; desiredLimitMb: number; providerActionCompleted: boolean }>>;
  getCoverageSummary(): Promise<CarrierResult<{ country: string; technologies: string[]; coverageNote: string; ruralRating: string; ipv6Note: string }>>;
}

function makeMockAdapter(meta: {
  code: string;
  name: string;
  envKey: string;
  technologies: string[];
  coverageNote: string;
  ruralRating: string;
  ipv6Note: string;
  prerequisites: string[];
}): CarrierProvider {
  const configured = () => Boolean(process.env[meta.envKey]?.trim());
  const note = (action: string) =>
    configured()
      ? `${meta.name} key detected, but live HTTP execution is not enabled yet (${action}). No carrier-side change was performed.`
      : `${meta.name} credentials (${meta.envKey}) not configured — MOCK only (${action}). No carrier-side change was performed.`;

  return {
    code: meta.code,
    name: meta.name,
    envKey: meta.envKey,
    prerequisites: meta.prerequisites,
    isConfigured: configured,
    getSimStatus(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        executionMode: 'MOCK',
        liveConnected: false,
        providerExecuted: false,
        carrierReportedStatus: null,
        carrier: meta.name,
        message: note('getSimStatus'),
        data: { iccid, status: null, networkRegistered: null },
      });
    },
    getDataUsage(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        executionMode: 'MOCK',
        liveConnected: false,
        providerExecuted: false,
        carrierReportedStatus: null,
        carrier: meta.name,
        message: note('getDataUsage — refusing to invent live carrier byte counts.'),
        data: { iccid, usedMb: null, limitMb: null, updatedAt: new Date().toISOString() },
      });
    },
    suspendSim(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        executionMode: 'MOCK',
        liveConnected: false,
        providerExecuted: false,
        carrierReportedStatus: null,
        carrier: meta.name,
        message: note('suspendSim — only desired/local DB state can be updated.'),
        data: { iccid, desiredStatus: 'SUSPENDED', providerActionCompleted: false },
      });
    },
    activateSim(iccid) {
      return Promise.resolve({
        mode: 'MOCK',
        executionMode: 'MOCK',
        liveConnected: false,
        providerExecuted: false,
        carrierReportedStatus: null,
        carrier: meta.name,
        message: note('activateSim — only desired/local DB state can be updated.'),
        data: { iccid, desiredStatus: 'ACTIVE', providerActionCompleted: false },
      });
    },
    changeDataPlan(iccid, newLimitMb) {
      return Promise.resolve({
        mode: 'MOCK',
        executionMode: 'MOCK',
        liveConnected: false,
        providerExecuted: false,
        carrierReportedStatus: null,
        carrier: meta.name,
        message: note('changeDataPlan — only local plan metadata updated.'),
        data: { iccid, desiredLimitMb: newLimitMb, providerActionCompleted: false },
      });
    },
    getCoverageSummary() {
      return Promise.resolve({
        mode: 'MOCK',
        executionMode: 'MOCK',
        liveConnected: false,
        providerExecuted: false,
        carrierReportedStatus: null,
        carrier: meta.name,
        message: 'Reference carrier specification summary (not a live coverage probe).',
        data: {
          country: 'AU',
          technologies: meta.technologies,
          coverageNote: meta.coverageNote,
          ruralRating: meta.ruralRating,
          ipv6Note: meta.ipv6Note,
        },
      });
    },
  };
}

export const TelstraIoTAdapter = makeMockAdapter({
  code: 'TELSTRA_IOT',
  name: 'Telstra IoT',
  envKey: 'TELSTRA_IOT_API_KEY',
  technologies: ['LTE-M', 'NB-IoT', '4G LTE Cat-1 (Band 28)'],
  coverageNote: 'Broadest regional, mining, and outback AU coverage (Band 28 / 700 MHz).',
  ruralRating: 'EXCELLENT',
  ipv6Note: 'From 1 July 2026, new dedicated M2M APNs (telstra.m2m) onboard to IPv6 Single-Stack. Verify native IPv6 server or dual-stack APN.',
  prerequisites: ['Telstra Enterprise IoT agreement', 'Cisco IoT Control Center / Jasper API credentials', 'Band 28 certified modem', 'IPv6 SS or IPv4v6 APN confirmation'],
});

export const OptusIoTAdapter = makeMockAdapter({
  code: 'OPTUS_IOT',
  name: 'Optus IoT',
  envKey: 'OPTUS_IOT_API_KEY',
  technologies: ['LTE-M', '4G LTE Cat-1 (Band 28)'],
  coverageNote: 'Strong metro and interstate highway corridor redundancy.',
  ruralRating: 'GOOD',
  ipv6Note: 'Confirm enterprise M2M APN IPv4/IPv6 context before fleet rollout.',
  prerequisites: ['Optus Enterprise IoT account', 'M2M Management API credentials', 'Approved enterprise APN'],
});

export const VodafoneIoTAdapter = makeMockAdapter({
  code: 'VODAFONE_IOT',
  name: 'Vodafone IoT',
  envKey: 'VODAFONE_IOT_API_KEY',
  technologies: ['NB-IoT', '4G LTE Cat-1'],
  coverageNote: 'Cost-effective metro Sydney, Melbourne, and Brisbane fleet deployments.',
  ruralRating: 'METRO_FOCUSED',
  ipv6Note: 'Confirm TPG/Vodafone IoT APN stack and roaming agreements.',
  prerequisites: ['TPG/Vodafone Business IoT account', 'IoT connectivity platform API credentials'],
});

export const MockCarrierAdapter = makeMockAdapter({
  code: '1NCE',
  name: '1NCE',
  envKey: 'ONCE_IOT_API_KEY',
  technologies: ['Multi-IMSI', 'LTE-M', 'NB-IoT', '4G LTE Cat-1'],
  coverageNote: 'Global flat-rate roaming SIM (500MB/10yr) — strong pilot option across AU roaming partners.',
  ruralRating: 'MULTI_CARRIER',
  ipv6Note: '1NCE APN iot.1nce.net supports standard IPv4 data transport across roaming partners (verify latency & AU operator steering).',
  prerequisites: ['1NCE business account & order', '1NCE Management API OAuth credentials (optional for live telemetry ingestion)'],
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
      executionMode: 'MOCK' as const,
      liveConnected: false,
      credentialsPresent: p.isConfigured(),
      requiredEnv: p.envKey,
      prerequisites: p.prerequisites,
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
      note: 'All carrier adapters operate strictly in MOCK mode until live M2M API integrations and credentials are provisioned. Ordinary GPS telemetry ingestion does NOT require carrier APIs.',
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
