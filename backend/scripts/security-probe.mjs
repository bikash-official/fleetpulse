// FleetPulse Security, JWT Fuzz, IDOR & Multi-Tenant Isolation Probe
// Creates a temporary Tenant B, verifies Tenant B sees ZERO of Tenant A's records,
// tests JWT fuzzing + header spoofing + IDOR probes, checks CSP headers in deploy/nginx.conf,
// then cleanly deletes Tenant B inside a transaction.

import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

const API = process.env.API_BASE_URL || 'http://localhost:3011';
const TENANT_A = 'tenant_fleetpulse_sydney';

async function main() {
  const prisma = new PrismaClient();
  const results = {};

  // 1. Pick a real Tenant A vehicle ID for IDOR probing
  const victimVehicle = await prisma.vehicle.findFirst({
    where: { tenantId: TENANT_A },
    select: { id: true, registrationNumber: true },
  });

  // 2. Register temporary Tenant B
  const unique = Date.now().toString(36);
  const emailB = `qa-tenant-b-${unique}@example.com.au`;
  const regRes = await fetch(`${API}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      companyName: `QA Isolation Test ${unique} Pty Ltd`,
      abn: '51 824 753 556',
      name: 'QA Tenant B',
      email: emailB,
      password: 'QaStrongPassword!2026',
      gstRegistered: true,
    }),
  });
  const regBody = await regRes.json();
  if (!regRes.ok) {
    throw new Error(`Tenant B register failed (${regRes.status}): ${JSON.stringify(regBody)}`);
  }
  const tokenB = regBody.accessToken;
  const tenantBId = regBody.tenant?.id || regBody.user?.tenantId;
  results.tenantBRegistered = { status: regRes.status, tenantId: tenantBId };

  // 3. Cross-tenant isolation: Tenant B queries major endpoints
  const authB = { Authorization: `Bearer ${tokenB}` };
  const isoChecks = {};

  const mRes = await fetch(`${API}/api/dashboard/metrics`, { headers: authB });
  const mJson = await mRes.json();
  isoChecks.dashboardTotalVehicles = mJson.totalVehicles;

  const aRes = await fetch(`${API}/api/alerts`, { headers: authB });
  const aJson = await aRes.json();
  isoChecks.alertsCount = Array.isArray(aJson) ? aJson.length : (aJson.items?.length ?? aJson.total ?? -1);

  const oRes = await fetch(`${API}/api/settings/objects`, { headers: authB });
  const oJson = await oRes.json();
  isoChecks.objectsCount = Array.isArray(oJson) ? oJson.length : -1;

  const iRes = await fetch(`${API}/api/settings/invoices`, { headers: authB });
  const iJson = await iRes.json();
  isoChecks.invoicesCount = Array.isArray(iJson) ? iJson.length : -1;

  const rRes = await fetch(`${API}/api/telemetry/routes?vehicleId=${victimVehicle.id}`, { headers: authB });
  const rText = await rRes.text();
  isoChecks.telemetryRoutesProbe = { status: rRes.status, bodyPreview: rText.slice(0, 120) };

  // 4. Header spoof attempt: Tenant B JWT + x-tenant-id: Tenant A
  const spoofRes = await fetch(`${API}/api/dashboard/metrics`, {
    headers: {
      Authorization: `Bearer ${tokenB}`,
      'x-tenant-id': TENANT_A,
    },
  });
  const spoofJson = await spoofRes.json();
  isoChecks.headerSpoofTotalVehicles = spoofJson.totalVehicles;

  // 5. IDOR mutation probe: Tenant B tries PATCHing Tenant A's vehicle
  const idorPatchRes = await fetch(`${API}/api/settings/objects/${victimVehicle.id}`, {
    method: 'PATCH',
    headers: { ...authB, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'HACKED' }),
  });
  isoChecks.idorPatchVictimStatus = idorPatchRes.status;

  results.tenantIsolation = {
    ...isoChecks,
    allZeroOrBlocked:
      isoChecks.dashboardTotalVehicles === 0 &&
      isoChecks.alertsCount === 0 &&
      isoChecks.objectsCount === 0 &&
      isoChecks.invoicesCount === 0 &&
      isoChecks.headerSpoofTotalVehicles === 0 &&
      idorPatchRes.status === 404,
  };

  // 6. JWT Fuzz tests on /api/auth/me
  const fuzzTokens = [
    { label: 'missing', header: undefined },
    { label: 'malformed', header: 'Bearer not-a-jwt' },
    { label: 'alg-none', header: 'Bearer eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiIxIiwidGVuYW50SWQiOiJ0ZW5hbnRfZmxlZXRwdWxzZV9zeWRuZXkifQ.' },
    { label: 'tampered-sig', header: `Bearer ${tokenB.slice(0, -4)}XXXX` },
  ];
  results.jwtFuzz = [];
  for (const t of fuzzTokens) {
    const r = await fetch(`${API}/api/auth/me`, {
      headers: t.header ? { Authorization: t.header } : {},
    });
    results.jwtFuzz.push({ case: t.label, status: r.status, rejected: r.status === 401 });
  }

  // 7. Nginx CSP / Security headers / Rate limit static audit
  const nginxConf = readFileSync(new URL('../../deploy/nginx.conf', import.meta.url), 'utf8');
  results.nginxChecks = {
    hasCSP: nginxConf.includes('Content-Security-Policy'),
    hasHSTS: nginxConf.includes('Strict-Transport-Security'),
    hasXFrameOptions: nginxConf.includes('X-Frame-Options'),
    hasAuthRateLimit: nginxConf.includes('zone=auth_limit'),
    hasApiRateLimit: nginxConf.includes('zone=api_limit'),
    telemetryEngineBasicAuthProtected: nginxConf.includes('auth_basic_user_file'),
  };

  // 8. Check Region Config (Task 8 live verification across AU, NP, IN)
  results.regionConfigs = {};
  for (const reg of ['ap-southeast-2', 'ap-south-np', 'ap-south-1']) {
    const rc = await fetch(`${API}/api/settings/region-config?region=${reg}`, {
      headers: { 'x-tenant-id': TENANT_A },
    });
    const rcj = await rc.json();
    results.regionConfigs[reg] = {
      status: rc.status,
      currency: rcj.currency,
      taxLabel: rcj.taxLabel,
      smsProvider: rcj.smsProvider,
      paymentProviders: rcj.paymentProviders,
      awsRegion: rcj.awsRegion,
    };
  }

  // 9. Clean up temporary Tenant B (plus any prior aborted QA Isolation Test tenants) in a single transaction
  const qaTenants = await prisma.tenant.findMany({
    where: {
      OR: [
        { id: tenantBId },
        { name: { startsWith: 'QA Isolation Test ' } },
      ],
    },
    select: { id: true },
  });
  const qaIds = qaTenants.map((t) => t.id);
  await prisma.$transaction(async (tx) => {
    await tx.userAccessLog.deleteMany({ where: { tenantId: { in: qaIds } } });
    await tx.auditLog.deleteMany({ where: { tenantId: { in: qaIds } } });
    await tx.emailLog.deleteMany({ where: { tenantId: { in: qaIds } } });
    await tx.user.deleteMany({ where: { tenantId: { in: qaIds } } });
    await tx.tenant.deleteMany({ where: { id: { in: qaIds } } });
  });
  results.tenantBCleanedUp = true;
  results.qaTenantsDeletedCount = qaIds.length;

  // Verify Tenant A victim vehicle untouched
  const afterVictim = await prisma.vehicle.findUnique({ where: { id: victimVehicle.id }, select: { name: true } });
  results.victimUntouched = afterVictim?.name !== 'HACKED';

  await prisma.$disconnect();
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
