"use client";

import { useState } from "react";
import { AlertCircle, Award, Plus, ShieldAlert, ShieldCheck, Star, UserCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface DriverV2Item {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  licenseNumber: string;
  licenseClass: string;
  licenseExpiry: string | null;
  medicalExpiry: string | null;
  licenseDaysLeft: number | null;
  licenseAlert: string;
  rfidTagId: string | null;
  emergencyContact: string | null;
  address: string | null;
  status: string;
  rating: number;
  safetyScore: number;
  ragStatus: string;
  consentCapturedAt: string | null;
  assignedVehicle: { id: string; registrationNumber: string; name: string } | null;
  assignments: Array<{ id: string; assignedAt: string; vehicle: { registrationNumber: string } }>;
  _count: { trips: number; elogViolations: number; dvirReports: number };
}

interface LeaderboardItem {
  rank: number;
  id: string;
  name: string;
  licenseClass: string;
  safetyScore: number;
  ragStatus: string;
  coachingTip: string;
  assignedVehicle: { registrationNumber: string } | null;
}

export default function DriversPage() {
  const [tab, setTab] = useState<"directory" | "leaderboard">("directory");
  const [ragFilter, setRagFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DriverV2Item | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [assigning, setAssigning] = useState<DriverV2Item | null>(null);
  const [vehicleId, setVehicleId] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [fName, setFName] = useState("");
  const [fPhone, setFPhone] = useState("+61 4");
  const [fLic, setFLic] = useState("");
  const [fClass, setFClass] = useState("HC");
  const [fLicExp, setFLicExp] = useState("");
  const [fMedExp, setFMedExp] = useState("");

  const qs = new URLSearchParams();
  if (ragFilter) qs.set("rag", ragFilter);
  if (search) qs.set("search", search);

  const driversRes = useApiResource<DriverV2Item[]>(`/api/drivers-v2?${qs.toString()}`);
  const leaderboardRes = useApiResource<LeaderboardItem[]>("/api/drivers-v2/leaderboard");
  const vehiclesRes = useApiResource<Array<{ id: string; registrationNumber: string }>>("/api/settings/objects");
  const { data: rawDrivers, error, isLoading, mutate } = driversRes;
  const leaderboard = leaderboardRes.data ?? [];
  const drivers = Array.isArray(rawDrivers) ? rawDrivers : [];
  const vehicles = Array.isArray(vehiclesRes.data) ? vehiclesRes.data : [];
  const ready = driversRes.data !== undefined && !driversRes.errorMessage && !driversRes.isLoading;

  const createDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fuelFetchJson("/api/drivers-v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fName,
          phone: fPhone,
          licenseNumber: fLic,
          licenseClass: fClass,
          licenseExpiry: fLicExp || undefined,
          medicalExpiry: fMedExp || undefined,
        }),
      });
      setNotice(`Added driver ${fName}.`);
      setAddOpen(false);
      setFName(""); setFLic("");
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to create driver.");
    }
  };

  const submitAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigning || !vehicleId || !consentChecked) return;
    try {
      await fuelFetchJson(`/api/settings/drivers/${assigning.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleId, consentAccepted: true }),
      });
      setNotice(`Assigned ${assigning.name} with AU Privacy Act 1988 consent recorded.`);
      setAssigning(null);
      setConsentChecked(false);
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Unable to assign driver.");
    }
  };

  const suspendExpired = async () => {
    const res = await fuelFetchJson<{ suspendedCount: number }>("/api/drivers-v2/auto-suspend-expired", { method: "POST" });
    setNotice(`Auto-suspended ${res.suspendedCount} drivers with expired licences.`);
    await mutate();
  };

  const expiring = drivers.filter((d) => d.licenseAlert !== "OK").length;
  const greenCount = drivers.filter((d) => d.ragStatus === "GREEN").length;

  return (
    <AppShell title="Drivers & Safety Scoring" subtitle="Profiles, RAG behavior scorecards, licence/medical expiries & Privacy Act consent">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Drivers & Safety" }]}
        title="Driver Management"
        badge="Phase 3"
        description="Manage Australian licensed operators, monitor RAG driving behavior scores, track medical/licence expiries, and record Privacy Act 1988 consent."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void suspendExpired()} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer"><ShieldAlert className="h-3.5 w-3.5 text-amber-600" /> Auto-Suspend Expired</button>
            <button type="button" onClick={() => setAddOpen(true)} className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"><Plus className="h-3.5 w-3.5" /> Add Driver</button>
          </div>
        }
      />

      <ResourceStatusBanner resources={[driversRes, leaderboardRes, vehiclesRes]} title="Unable to load drivers" />

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Drivers", value: ready ? drivers.length : "—", accent: "#0B1E3B" },
          { label: "GREEN Score (≥85)", value: ready ? greenCount : "—", accent: "#22c55e" },
          { label: "Licence Alerts", value: ready ? expiring : "—", accent: "#f59e0b" },
          { label: "Consent Recorded", value: ready ? drivers.filter((d) => d.consentCapturedAt).length : "—", accent: "#1D4ED8" },
        ]}
      />

      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#22c55e]" />
        <span><strong>Australian Privacy Act 1988:</strong> GPS tracking &amp; fatigue monitoring require recorded driver consent.</span>
      </div>

      {notice && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-900">{notice}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex gap-2">
          <button type="button" onClick={() => setTab("directory")} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${tab === "directory" ? "bg-[#0B1E3B] text-white" : "border bg-white dark:bg-[#0F1E35]"}`}>Directory ({ready ? drivers.length : "—"})</button>
          <button type="button" onClick={() => setTab("leaderboard")} className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${tab === "leaderboard" ? "bg-[#0B1E3B] text-white" : "border bg-white dark:bg-[#0F1E35]"}`}><Award className="h-3.5 w-3.5" /> RAG Leaderboard</button>
        </div>
        {tab === "directory" && (
          <div className="flex gap-2">
            <input aria-label="Search drivers by name or licence" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or licence..." className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <select aria-label="Filter drivers by RAG score" value={ragFilter} onChange={(e) => setRagFilter(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">All RAG</option>
              <option value="GREEN">GREEN</option>
              <option value="AMBER">AMBER</option>
              <option value="RED">RED</option>
            </select>
          </div>
        )}
      </div>

      {tab === "directory" && (
        isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="fp-card h-48 animate-pulse bg-slate-100 dark:bg-[#10213A]" />)}</div>
        ) : error ? (
          <div className="fp-card flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <AlertCircle className="h-7 w-7 text-red-600" />
            <p className="text-xs font-semibold">Unable to load drivers</p>
            <p className="text-xs text-slate-500">{error.message}</p>
            <button type="button" onClick={() => void mutate()} className="mt-2 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">Retry</button>
          </div>
        ) : drivers.length === 0 ? (
          <div className="fp-card p-4"><EmptyState title="No drivers found" description="Add a driver or clear filters." /></div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {drivers.map((d) => (
              <div key={d.id} className="fp-card flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B1E3B] text-xs font-bold text-white">
                        {d.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
                      </div>
                      <div>
                        <button type="button" onClick={() => setSelected(d)} className="text-left text-sm font-bold hover:text-[#1D4ED8] cursor-pointer">{d.name}</button>
                        <p className="font-mono text-[11px] text-slate-500">{d.licenseNumber} · {d.licenseClass}</p>
                      </div>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      d.ragStatus === "GREEN" ? "bg-emerald-100 text-emerald-800" : d.ragStatus === "AMBER" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"
                    }`}>{d.ragStatus}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-[#10213A]"><div className="text-[10px] text-slate-400">Score</div><div className="font-bold text-[#22c55e] tabular-nums">{d.safetyScore}</div></div>
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-[#10213A]"><div className="text-[10px] text-slate-400">Vehicle</div><div className="font-mono text-[11px] font-bold">{d.assignedVehicle?.registrationNumber ?? "—"}</div></div>
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-[#10213A]"><div className="text-[10px] text-slate-400">Trips</div><div className="font-bold tabular-nums">{d._count.trips}</div></div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {d.rating.toFixed(1)}</span>
                    <span>{d.licenseAlert === "OK" ? "Licence OK" : `Licence ${d.licenseAlert}`}</span>
                    <span>{d.status}</span>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setSelected(d)} className="flex-1 rounded-lg border py-1.5 text-xs font-semibold cursor-pointer">Details</button>
                  <button type="button" onClick={() => { setAssigning(d); setVehicleId(d.assignedVehicle?.id ?? vehicles[0]?.id ?? ""); }} className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] py-1.5 text-xs font-semibold text-white cursor-pointer"><UserCheck className="h-3.5 w-3.5" /> Assign</button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === "leaderboard" && (
        <section className="fp-card overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#10213A]"><tr><th className="px-4 py-2.5">Rank</th><th className="px-4 py-2.5">Driver</th><th className="px-4 py-2.5">Vehicle</th><th className="px-4 py-2.5 text-right">Score</th><th className="px-4 py-2.5">RAG</th><th className="px-4 py-2.5">Coaching Tip</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {leaderboard.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono font-bold">#{l.rank}</td>
                  <td className="px-4 py-2 font-semibold">{l.name}</td>
                  <td className="px-4 py-2 font-mono">{l.assignedVehicle?.registrationNumber ?? "—"}</td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{l.safetyScore}/100</td>
                  <td className="px-4 py-2 font-bold">{l.ragStatus}</td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{l.coachingTip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <DetailDrawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name ?? ""} subtitle={selected ? `${selected.licenseNumber} · Class ${selected.licenseClass}` : undefined}>
        {selected && (
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 dark:bg-[#10213A]">
              <div><dt className="text-slate-400">Phone</dt><dd className="font-mono">{selected.phone}</dd></div>
              <div><dt className="text-slate-400">RFID Tag</dt><dd className="font-mono">{selected.rfidTagId ?? "—"}</dd></div>
              <div><dt className="text-slate-400">Licence Expiry</dt><dd className="font-mono">{selected.licenseExpiry?.slice(0, 10) ?? "—"}</dd></div>
              <div><dt className="text-slate-400">Medical Expiry</dt><dd className="font-mono">{selected.medicalExpiry?.slice(0, 10) ?? "—"}</dd></div>
              <div><dt className="text-slate-400">Emergency Contact</dt><dd>{selected.emergencyContact ?? "—"}</dd></div>
              <div><dt className="text-slate-400">DVIR / Violations</dt><dd>{selected._count.dvirReports} / {selected._count.elogViolations}</dd></div>
            </dl>
            <div>
              <h4 className="font-bold mb-1.5">Recent Vehicle Assignments</h4>
              {selected.assignments.length === 0 ? <p className="text-slate-500">No assignment history.</p> : selected.assignments.map((a) => (
                <div key={a.id} className="flex justify-between rounded bg-slate-50 px-3 py-1.5 mb-1 dark:bg-[#10213A]">
                  <span className="font-mono font-semibold">{a.vehicle.registrationNumber}</span>
                  <span className="text-slate-400">{a.assignedAt.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </DetailDrawer>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={(e) => void createDriver(e)} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-[#0F1E35] text-xs">
            <h2 className="text-sm font-bold">Add New Driver</h2>
            <input required value={fName} onChange={(e) => setFName(e.target.value)} placeholder="Full name *" className="w-full rounded-lg border px-3 py-2 dark:bg-[#10213A]" />
            <input required value={fPhone} onChange={(e) => setFPhone(e.target.value)} placeholder="Phone (+61...)" className="w-full rounded-lg border px-3 py-2 dark:bg-[#10213A]" />
            <div className="grid grid-cols-2 gap-2">
              <input required value={fLic} onChange={(e) => setFLic(e.target.value)} placeholder="Licence # *" className="rounded-lg border px-3 py-2 font-mono dark:bg-[#10213A]" />
              <select value={fClass} onChange={(e) => setFClass(e.target.value)} className="rounded-lg border px-3 py-2 dark:bg-[#10213A]"><option>HC</option><option>MC</option><option>HR</option><option>LR</option></select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label>Licence Expiry<input type="date" value={fLicExp} onChange={(e) => setFLicExp(e.target.value)} className="mt-1 w-full rounded-lg border px-2 py-1.5 dark:bg-[#10213A]" /></label>
              <label>Medical Expiry<input type="date" value={fMedExp} onChange={(e) => setFMedExp(e.target.value)} className="mt-1 w-full rounded-lg border px-2 py-1.5 dark:bg-[#10213A]" /></label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">Create Driver</button>
            </div>
          </form>
        </div>
      )}

      {assigning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={(e) => void submitAssign(e)} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl dark:bg-[#0F1E35] text-xs">
            <h2 className="text-base font-bold">Assign {assigning.name}</h2>
            <select required value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full rounded-lg border px-3 py-2 dark:bg-[#10213A]">
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
            </select>
            <label className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
              <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5 accent-[#22c55e]" />
              <span>Driver consents to GPS location, speed, and NHVR fatigue monitoring under the Australian Privacy Act 1988.</span>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssigning(null)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
              <button type="submit" disabled={!consentChecked} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white disabled:opacity-45 cursor-pointer">Confirm Assignment</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
