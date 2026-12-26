import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
  console.error('Refusing to run enterprise demo seed in production.');
  process.exit(1);
}

const prisma = new PrismaClient();
const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';

async function main() {
  const [vehicles, tickets] = await Promise.all([
    prisma.vehicle.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 5, orderBy: { registrationNumber: 'asc' } }),
    prisma.ticket.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 3 }),
  ]);

  // 1. Reseller
  const reseller = await prisma.reseller.upsert({
    where: { code: 'RES-AU-01' },
    update: {},
    create: {
      code: 'RES-AU-01',
      name: 'Sydney Fleet Partners Pty Ltd',
      contactEmail: 'partners@fleetpulse.com.au',
      region: 'ap-southeast-2',
      commissionPct: 18,
    },
  });

  // 2. Branches
  const branches = [
    { code: 'BR-SYD-MET', name: 'Sydney Metro Hub', city: 'Sydney', address: '120 George St, Sydney NSW 2000' },
    { code: 'BR-SYD-WST', name: 'Western Sydney Depot', city: 'Blacktown', address: '44 Prospect Hwy, Blacktown NSW 2148' },
    { code: 'BR-SYD-PTB', name: 'Port Botany Yard', city: 'Port Botany', address: '18 Foreshore Rd, Port Botany NSW 2036' },
  ];
  for (const b of branches) {
    await prisma.branch.upsert({
      where: { tenantId_code: { tenantId: TENANT_ID, code: b.code } },
      update: {},
      create: { tenantId: TENANT_ID, ...b, region: 'ap-southeast-2' },
    });
  }

  // 3. SIM Carriers & Resources (MOCK mode only)
  const carrier1nce = await prisma.simCarrier.upsert({
    where: { tenantId_code: { tenantId: TENANT_ID, code: '1NCE' } },
    update: {},
    create: { tenantId: TENANT_ID, code: '1NCE', name: '1NCE IoT Global', country: 'AU', apiMode: 'MOCK' },
  });
  const carrierTelstra = await prisma.simCarrier.upsert({
    where: { tenantId_code: { tenantId: TENANT_ID, code: 'TELSTRA_IOT' } },
    update: {},
    create: { tenantId: TENANT_ID, code: 'TELSTRA_IOT', name: 'Telstra IoT (Mock Adapter)', country: 'AU', apiMode: 'MOCK' },
  });
  const sims = [
    { iccid: '8941000000000001001', msisdn: '+61400001001', carrierId: carrier1nce.id, vIdx: 0, consentStatus: 'GRANTED', mb: 14.2 },
    { iccid: '8941000000000001002', msisdn: '+61400001002', carrierId: carrier1nce.id, vIdx: 1, consentStatus: 'GRANTED', mb: 21.8 },
    { iccid: '8961010000000002001', msisdn: '+61400002001', carrierId: carrierTelstra.id, vIdx: 2, consentStatus: 'GRANTED', mb: 9.6 },
    { iccid: '8961010000000002002', msisdn: '+61400002002', carrierId: carrierTelstra.id, vIdx: 3, consentStatus: 'REVOKED', mb: 0.4 },
  ];
  for (const s of sims) {
    await prisma.simResource.upsert({
      where: { tenantId_iccid: { tenantId: TENANT_ID, iccid: s.iccid } },
      update: {},
      create: {
        tenantId: TENANT_ID,
        carrierId: s.carrierId,
        vehicleId: vehicles[s.vIdx]?.id ?? null,
        iccid: s.iccid,
        msisdn: s.msisdn,
        apn: 'iot.1nce.net',
        trackingMode: 'SIM_NETWORK_APPROX',
        monthlyDataMb: s.mb,
        consentStatus: s.consentStatus,
        consentCapturedAt: new Date(Date.now() - 30 * 86_400_000),
        consentRevokedAt: s.consentStatus === 'REVOKED' ? new Date(Date.now() - 2 * 86_400_000) : null,
      },
    });
  }

  // 4. Address Book Entries
  const addrs = [
    { code: 'ADDR-SYD-01', name: 'Port Botany Container Terminal', category: 'PORT', address: 'Bumborah Point Rd, Port Botany NSW', lat: -33.9721, lon: 151.2195 },
    { code: 'ADDR-SYD-02', name: 'Sydney Airport Cargo Terminal', category: 'AIRPORT', address: 'Link Rd, Mascot NSW 2020', lat: -33.9399, lon: 151.1753 },
    { code: 'ADDR-SYD-03', name: 'Western Sydney Distribution Hub', category: 'DEPOT', address: 'Eastern Creek Dr, Eastern Creek NSW', lat: -33.802, lon: 150.858 },
    { code: 'ADDR-SYD-04', name: 'Penrith Regional Workshop', category: 'WORKSHOP', address: 'Castlereagh Rd, Penrith NSW 2750', lat: -33.7511, lon: 150.6942 },
  ];
  for (const a of addrs) {
    await prisma.addressBookEntry.upsert({
      where: { tenantId_code: { tenantId: TENANT_ID, code: a.code } },
      update: {},
      create: { tenantId: TENANT_ID, code: a.code, name: a.name, category: a.category, address: a.address, latitude: a.lat, longitude: a.lon },
    });
  }

  // 5. Alert Escalation Rules
  const existingEsc = await prisma.alertEscalationRule.count({ where: { tenantId: TENANT_ID } });
  if (existingEsc === 0) {
    await prisma.alertEscalationRule.createMany({
      data: [
        { tenantId: TENANT_ID, name: 'Critical SOS / Overspeed Escalation', priority: 'HIGH', escalateAfterMin: 10, targetRole: 'OWNER', channels: ['EMAIL', 'SMS', 'PUSH'] },
        { tenantId: TENANT_ID, name: 'Unacknowledged Warning Escalation', priority: 'MEDIUM', escalateAfterMin: 30, targetRole: 'MANAGER', channels: ['EMAIL'] },
      ],
    });
  }

  // 6. Ticket Comments
  const existingComments = await prisma.ticketComment.count({ where: { tenantId: TENANT_ID } });
  if (existingComments === 0 && tickets.length > 0) {
    await prisma.ticketComment.createMany({
      data: tickets.map((t, idx) => ({
        tenantId: TENANT_ID,
        ticketId: t.id,
        authorEmail: 'support@fleetpulse.com.au',
        body: idx === 0 ? 'Diagnosed cable harness — technician dispatched.' : 'Confirmed signal restored after power cycle.',
        isInternal: idx === 1,
      })),
    });
  }

  console.log(JSON.stringify({ reseller: reseller.code, branches: branches.length, sims: sims.length, addresses: addrs.length }));
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => prisma.$disconnect());
