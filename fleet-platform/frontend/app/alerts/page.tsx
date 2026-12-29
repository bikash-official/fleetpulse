"use client";

import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Megaphone, Plus, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PushNotificationManager } from "@/components/PushNotificationManager";
import { ListSkeleton } from "@/components/Skeleton";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface AlertRow {
  id: string;
  code: string;
  type: string;
  priority: string;
  message: string;
  isAcknowledged: boolean;
  occurredAt: string;
  vehicle?: { registrationNumber: string; branchName: string } | null;
}

interface AnnouncementRow {
  id: string;
  code: string;
  title: string;
  message: string;
  audience: string;
  publishedAt: string;
}

interface AlertRuleRow {
  id: string;
  code: string;
  name: string;
  ruleType: string;
  thresholdValue: number | null;
  thresholdUnit: string | null;
  channels: string[] | null;
  isEnabled: boolean;
}

const READ_KEY = "fleetpulse_read_alerts_v1";

export default function AlertsPage() {
  const [priority, setPriority] = useState("");
  const [ackFilter, setAckFilter] = useState("");
  const [tab, setTab] = useState<"notifications" | "announcements" | "rules">("notifications");
  const [readIds, setReadIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [newRule, setNewRule] = useState({ name: "", ruleType: "OVERSPEED", thresholdValue: "100", thresholdUnit: "km/h" });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(READ_KEY);
      if (saved) void Promise.resolve().then(() => setReadIds(JSON.parse(saved) as string[]));
    } catch {
      // Ignore
    }
  }, []);

  const query = new URLSearchParams();
  if (priority) query.set("priority", priority);
  if (ackFilter) query.set("ack", ackFilter);
  const alertsRes = useApiResource<AlertRow[]>(`/api/alerts?${query.toString()}`, { refreshInterval: 15000 });
  const annRes = useApiResource<AnnouncementRow[]>("/api/settings/announcements");
  const countsRes = useApiResource<{ high: number; medium: number; low: number; unacknowledgedTotal: number }>("/api/alerts/counts");
  const rulesRes = useApiResource<AlertRuleRow[]>("/api/alerts/rules");
  const sosRes = useApiResource<{ count: number; events: Array<{ id: string; code: string; message: string; occurredAt: string; vehicle?: { registrationNumber: string; lastLatitude: number | null; lastLongitude: number | null; drivers?: Array<{ name: string }> } | null }> }>("/api/sos/active", { refreshInterval: 10000 });
  const alerts = alertsRes.data ?? [];
  const announcements = annRes.data ?? [];
  const counts = countsRes.data;
  const rules = rulesRes.data ?? [];
  const sosData = sosRes.data;
  const mutate = alertsRes.mutate;
  const mutateRules = rulesRes.mutate;
  const mutateSos = sosRes.mutate;

  const sendTestSos = async () => {
    const res = await fetchWithAuthRetry("/api/sos", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: "Dispatcher SOS test drill" }),
    });
    if (res.ok) {
      setNotice("SOS test alert dispatched via EMAIL + SMS + PUSH.");
      await Promise.all([mutate(), mutateSos()]);
    }
  };

  const markRead = (id: string) => {
    const next = Array.from(new Set([...readIds, id]));
    setReadIds(next);
    try { window.localStorage.setItem(READ_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const ackAlert = async (id: string) => {
    markRead(id);
    await fetchWithAuthRetry(`/api/alerts/${id}/ack`, DEFAULT_TENANT_ID, { method: "POST" });
    await mutate();
  };

  const testSendRule = async (id: string, name: string) => {
    const res = await fetchWithAuthRetry(`/api/alerts/rules/${id}/test-send`, DEFAULT_TENANT_ID, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setNotice(`Test notification dispatched for "${name}" via ${(data.deliveries ?? []).map((d: { channel: string; mode: string }) => `${d.channel} (${d.mode})`).join(", ")}.`);
    }
  };

  const createRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchWithAuthRetry("/api/alerts/rules", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...newRule, thresholdValue: Number(newRule.thresholdValue), channels: ["EMAIL", "SMS", "PUSH"] }),
    });
    setNewRule({ name: "", ruleType: "OVERSPEED", thresholdValue: "100", thresholdUnit: "km/h" });
    await mutateRules();
  };

  return (
    <AppShell title="Notifications & Alerts Center" subtitle="High / Medium / Low triage, broadcast announcements, per-user read state, and multi-channel rule delivery">
      <ResourceStatusBanner resources={[alertsRes, annRes, countsRes, rulesRes, sosRes]} />
      {/* Dedicated Red SOS / Panic Banner */}
      {(sosData?.count ?? 0) > 0 && (
        <div className="rounded-xl border border-red-300 bg-red-600 px-5 py-3 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <div className="font-bold tracking-wide uppercase">🚨 ACTIVE SOS / PANIC ALERT ({sosData?.count})</div>
            <div className="opacity-95">{sosData?.events[0]?.message}</div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => sosData?.events[0] && void ackAlert(sosData.events[0].id).then(() => mutateSos())} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-red-700 cursor-pointer">Acknowledge SOS</button>
          </div>
        </div>
      )}
      <PushNotificationManager />
      <div className="flex justify-end">
        <button type="button" onClick={() => void sendTestSos()} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-100 cursor-pointer">
          <Send className="h-3 w-3" /> Test SOS Panic Dispatch
        </button>
      </div>
      {/* Three Priority Count Cards: High (red) / Medium (amber) / Low (green) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fp-card p-5" style={{ borderTopWidth: "4px", borderTopColor: "#ef4444" }}>
          <div className="text-xs font-semibold text-[#b91c1c]">High Priority</div>
          <div className="mt-2 text-4xl font-bold tabular-nums text-[#b91c1c]">{counts?.high ?? 0}</div>
          <div className="mt-1 text-[11px] text-slate-600">Overspeed, Power Cut, Tow, SOS</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "4px", borderTopColor: "#f59e0b" }}>
          <div className="text-xs font-semibold text-[#92400e]">Medium Priority</div>
          <div className="mt-2 text-4xl font-bold tabular-nums text-[#92400e]">{counts?.medium ?? 0}</div>
          <div className="mt-1 text-[11px] text-slate-600">Geofence, Idling, Low Battery, Disconnected</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "4px", borderTopColor: "#22c55e" }}>
          <div className="text-xs font-semibold text-[#166534]">Low Priority</div>
          <div className="mt-2 text-4xl font-bold tabular-nums text-[#166534]">{counts?.low ?? 0}</div>
          <div className="mt-1 text-[11px] text-slate-500">Routine Ignition &amp; Hub Entry Events</div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-medium text-blue-900">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button type="button" onClick={() => setTab("notifications")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "notifications" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            <BellRing className="h-3.5 w-3.5 text-red-500" /> Notifications ({alerts.length})
          </button>
          <button type="button" onClick={() => setTab("announcements")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "announcements" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            <Megaphone className="h-3.5 w-3.5" /> Announcements ({announcements.length})
          </button>
          <button type="button" onClick={() => setTab("rules")} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "rules" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            Alert Rules ({rules.length})
          </button>
        </div>

        {tab === "notifications" && (
          <div className="flex gap-2 text-xs">
            <select aria-label="Filter by alert priority" value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">All Priorities</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
            <select aria-label="Filter by acknowledgement state" value={ackFilter} onChange={(e) => setAckFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">All States</option>
              <option value="false">Unacknowledged</option>
              <option value="true">Acknowledged</option>
            </select>
          </div>
        )}
      </div>

      {tab === "notifications" && (
        <section className="fp-card overflow-hidden">
          {alertsRes.isInitialLoad ? (
            <ListSkeleton rows={5} />
          ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]">
              <tr>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Rule Type</th>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-4 py-2.5">Message</th>
                <th className="px-4 py-2.5">Occurred</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {alerts.map((a) => {
                const isRead = readIds.includes(a.id) || a.isAcknowledged;
                return (
                  <tr key={a.id} className={isRead ? "opacity-75" : "font-medium"}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{a.vehicle?.registrationNumber ?? "—"}</td>
                    <td className="px-4 py-2.5">{a.type}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        a.priority === "HIGH" ? "bg-red-100 text-red-700" : a.priority === "MEDIUM" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"
                      }`}>{a.priority}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{a.message}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-400">{a.occurredAt.slice(0, 16).replace("T", " ")}</td>
                    <td className="px-4 py-2.5 text-right">
                      {a.isAcknowledged ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> Ack</span>
                      ) : (
                        <button type="button" onClick={() => void ackAlert(a.id)} className="rounded-md bg-[#0B1E3B] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer">
                          Acknowledge
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}
        </section>
      )}

      {tab === "announcements" && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {announcements.map((ann) => (
            <div key={ann.id} className="fp-card space-y-2 p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Megaphone className="h-4 w-4 text-[#1D4ED8]" />
                  {ann.title}
                </h3>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                  {ann.audience}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{ann.message}</p>
              <div className="font-mono text-[10px] text-slate-400">
                {ann.code} · {ann.publishedAt.slice(0, 16).replace("T", " ")}
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === "rules" && (
        <section className="fp-card space-y-4 p-5">
          <form onSubmit={createRule} className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-5">
            <input required placeholder="Rule Name" value={newRule.name} onChange={(e) => setNewRule({ ...newRule, name: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <select value={newRule.ruleType} onChange={(e) => setNewRule({ ...newRule, ruleType: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              {["OVERSPEED", "GEOFENCE_IN", "GEOFENCE_OUT", "IGNITION_ON", "IGNITION_OFF", "POWER_CUT", "TOW", "IDLE", "BATTERY_LOW", "DISCONNECTED", "SOS"].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input type="number" placeholder="Threshold" value={newRule.thresholdValue} onChange={(e) => setNewRule({ ...newRule, thresholdValue: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <input placeholder="Unit" value={newRule.thresholdUnit} onChange={(e) => setNewRule({ ...newRule, thresholdUnit: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white cursor-pointer">
              <Plus className="h-3.5 w-3.5" /> Add Rule
            </button>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-[#1E3354]">
            {rules.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <BellRing className="h-4 w-4 text-red-500" />
                  <span className="font-semibold">{r.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">{r.ruleType} ({r.thresholdValue ?? "—"} {r.thresholdUnit ?? ""})</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => void testSendRule(r.id, r.name)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <Send className="h-3 w-3" /> Test Send
                  </button>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${r.isEnabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                    {r.isEnabled ? "ACTIVE" : "PAUSED"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </AppShell>
  );
}
