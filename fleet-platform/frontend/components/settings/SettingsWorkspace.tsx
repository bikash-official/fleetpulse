"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Building2,
  Check,
  Copy,
  KeyRound,
  Plus,
  Send,
  Shield,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { ScheduleReportPanel } from "@/components/ScheduleReportPanel";
import { GeofenceMap } from "@/components/GeofenceMap";
import { useTheme } from "@/components/ThemeProvider";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import {
  settingsApi,
  type AlertRuleRecord,
  type AnnouncementRecord,
  type ApiKeyRecord,
  type DriverRecord,
  type ExpenseCategoryRecord,
  type GeofenceRecord,
  type ObjectRecord,
  type PartRecord,
  type ReminderRecord,
  type TariffPlanRecord,
  type TechnicianRecord,
  type TechnicianTaskRecord,
  type UserRecord,
  type VendorRecord,
} from "@/lib/fleet-api";

export type SettingsTab =
  | "general"
  | "master"
  | "geofence"
  | "technical"
  | "billing"
  | "bulk"
  | "developer"
  | "profile";

interface BulkPreviewRow {
  registrationNumber: string;
  name: string;
  companyName: string;
  branchName: string;
  make: string;
  model: string;
  imei: string;
}

const TAB_META: Record<SettingsTab, { title: string; subtitle: string; href: string }> = {
  general: {
    title: "Settings · General",
    subtitle: "Portal users, fleet objects, alert rules, and driver roster",
    href: "/settings/general",
  },
  master: {
    title: "Settings · Master",
    subtitle: "Announcements, maintenance reminders, expense categories, and command center",
    href: "/settings/master",
  },
  geofence: {
    title: "Settings · Geofences",
    subtitle: "Depot polygons, port zones, and arrival/departure radii",
    href: "/settings/geofences",
  },
  technical: {
    title: "Settings · Technical",
    subtitle: "Field technicians, installation schedules, and technical tasks",
    href: "/settings/technical",
  },
  billing: {
    title: "Settings · Billing Config",
    subtitle: "Tariff plans, telematics parts catalog, and approved vendors",
    href: "/settings/billing",
  },
  bulk: {
    title: "Settings · Bulk Actions",
    subtitle: "CSV vehicle import preview and batch tenant upsert",
    href: "/settings/bulk",
  },
  developer: {
    title: "Settings · API Keys",
    subtitle: "Scoped REST API keys with SHA-256 hashing and revocation",
    href: "/settings/developer",
  },
  profile: {
    title: "Settings · Profile & AU",
    subtitle: "White-label branding, ABN validation, theme, tax invoices, and audit log",
    href: "/settings/profile",
  },
};

const DEFAULT_REMINDER_DATE = "2026-12-31";
const DEFAULT_TASK_DATE = "2026-12-22";

function parseBulkCsv(text: string): BulkPreviewRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = (name: string, fallback: number) => {
    const found = headers.indexOf(name);
    return found >= 0 ? found : fallback;
  };
  return lines.slice(1).map((line) => {
    const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    return {
      registrationNumber: cols[idx("registrationnumber", 0)] ?? "",
      name: cols[idx("name", 1)] ?? "",
      companyName: cols[idx("companyname", 2)] ?? "FleetPulse Logistics Pty Ltd",
      branchName: cols[idx("branchname", 3)] ?? "Sydney Metro Hub",
      make: cols[idx("make", 4)] ?? "",
      model: cols[idx("model", 5)] ?? "",
      imei: cols[idx("imei", 6)] ?? "",
    };
  });
}

export function SettingsWorkspace({ initialTab = "general" }: { initialTab?: SettingsTab }) {
  const router = useRouter();
  const activeTab = initialTab;
  const { theme, toggleTheme } = useTheme();
  const [addDeviceOpen, setAddDeviceOpen] = useState(false);
  const [deviceForm, setDeviceForm] = useState({ registrationNumber: "", name: "", imei: "", protocol: "teltonika", apn: "iot.1nce.net" });
  const [configCard, setConfigCard] = useState<{ hardware: string; imei: string; registrationNumber: string; serverHost: string; protocol: string; port: number; transport: string; apn: string; smsCommands: string[] } | null>(null);
  const [customForm, setCustomForm] = useState({ name: "FleetPulse Sydney Operations", abn: "51 824 753 556", region: "ap-southeast-2", logoUrl: "", sidebarTitle: "FleetPulse", brandColor: "#0B1E3B", defaultAppTier: "STANDARD" });
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string; entity: string; userEmail: string | null; at: string }>>([]);
  const [invoices, setInvoices] = useState<Array<{ id: string; invoiceNumber: string; tariffPlanName: string; subtotalAud: number; gstAud: number; totalAud: number; status: string }>>([]);
  const [generalSub, setGeneralSub] = useState<"users" | "objects" | "alerts" | "drivers">("users");
  const [masterSub, setMasterSub] = useState<
    "announcements" | "reminders" | "rules" | "utilization" | "expenses" | "trip" | "command"
  >("announcements");
  const [notice, setNotice] = useState<string | null>(null);

  // Loaded datasets
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [objects, setObjects] = useState<ObjectRecord[]>([]);
  const [objectSearch, setObjectSearch] = useState("");
  const [alertRules, setAlertRules] = useState<AlertRuleRecord[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategoryRecord[]>([]);
  const [geofences, setGeofences] = useState<GeofenceRecord[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianRecord[]>([]);
  const [techTasks, setTechTasks] = useState<TechnicianTaskRecord[]>([]);
  const [tariffPlans, setTariffPlans] = useState<TariffPlanRecord[]>([]);
  const [parts, setParts] = useState<PartRecord[]>([]);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);

  // Form states
  const [newUser, setNewUser] = useState({ name: "", email: "", role: "OPERATOR" });
  const [newDriver, setNewDriver] = useState({
    name: "",
    phone: "",
    licenseNumber: "",
    licenseClass: "HC",
    email: "",
  });
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: "",
    message: "",
    audience: "ALL",
  });
  const [newReminder, setNewReminder] = useState({
    title: "",
    reminderType: "MAINTENANCE",
    dueDate: DEFAULT_REMINDER_DATE,
  });
  const [newExpenseCat, setNewExpenseCat] = useState({ name: "", description: "" });
  const [cmdForm, setCmdForm] = useState({
    vehicleId: "",
    commandType: "positionSingle",
    notes: "",
  });

  // Geofence drawer
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [newGeofence, setNewGeofence] = useState({
    name: "",
    description: "",
    color: "#1D4ED8",
  });

  // Technical forms
  const [newTech, setNewTech] = useState({
    name: "",
    email: "",
    phone: "",
    specialty: "GPS_INSTALLER",
    region: "Sydney Metro",
  });
  const [newTask, setNewTask] = useState({
    technicianId: "",
    title: "",
    taskType: "INSPECTION",
    scheduledFor: DEFAULT_TASK_DATE,
  });

  // Billing forms
  const [newPart, setNewPart] = useState({
    sku: "",
    name: "",
    category: "TELEMATICS",
    unitPriceAud: "95",
    stockQuantity: "10",
  });
  const [newVendor, setNewVendor] = useState({
    name: "",
    contactName: "",
    email: "",
    phone: "",
    serviceType: "MAINTENANCE",
  });

  // Bulk CSV state
  const [bulkRows, setBulkRows] = useState<BulkPreviewRow[]>([]);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // Developer API Keys state
  const [newKeyName, setNewKeyName] = useState("");
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const flash = (msg: string) => setNotice(msg);
  const [tabLoading, setTabLoading] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    if (activeTab === "bulk") {
      setTabError(null);
      setTabLoading(false);
      return;
    }
    setTabLoading(true);
    setTabError(null);
    const errors: string[] = [];
    const safeRun = async <T,>(label: string, fn: () => Promise<T>, onOk: (val: T) => void) => {
      try {
        onOk(await fn());
      } catch (err) {
        errors.push(`${label}: ${err instanceof Error ? err.message : "request failed"}`);
      }
    };

    const tasks: Array<Promise<void>> = [];
    if (activeTab === "general") {
      tasks.push(
        safeRun("Users", () => settingsApi.listUsers(), setUsers),
        safeRun("Objects", () => settingsApi.listObjects(), (objList) => {
          setObjects(objList);
          if (objList.length > 0) {
            const firstObjId = objList[0].id;
            setCmdForm((prev) => (prev.vehicleId ? prev : { ...prev, vehicleId: firstObjId }));
          }
        }),
        safeRun("Alert Rules", () => settingsApi.listAlertRules(), setAlertRules),
        safeRun("Drivers", () => settingsApi.listDrivers(), setDrivers),
      );
    } else if (activeTab === "master") {
      tasks.push(
        safeRun("Announcements", () => settingsApi.listAnnouncements(), setAnnouncements),
        safeRun("Reminders", () => settingsApi.listReminders(), setReminders),
        safeRun("Expense Categories", () => settingsApi.listExpenseCategories(), setExpenseCategories),
        safeRun("Objects", () => settingsApi.listObjects(), (objList) => {
          setObjects(objList);
          if (objList.length > 0) {
            const firstObjId = objList[0].id;
            setCmdForm((prev) => (prev.vehicleId ? prev : { ...prev, vehicleId: firstObjId }));
          }
        }),
      );
    } else if (activeTab === "geofence") {
      tasks.push(safeRun("Geofences", () => settingsApi.listGeofences(), setGeofences));
    } else if (activeTab === "technical") {
      tasks.push(
        safeRun("Technicians", () => settingsApi.listTechnicians(), (techList) => {
          setTechnicians(techList);
          if (techList.length > 0) {
            const firstTechId = techList[0].id;
            setNewTask((prev) => (prev.technicianId ? prev : { ...prev, technicianId: firstTechId }));
          }
        }),
        safeRun("Tasks", () => settingsApi.listTechnicianTasks(), setTechTasks),
      );
    } else if (activeTab === "billing") {
      tasks.push(
        safeRun("Tariff Plans", () => settingsApi.listTariffPlans(), setTariffPlans),
        safeRun("Parts", () => settingsApi.listParts(), setParts),
        safeRun("Vendors", () => settingsApi.listVendors(), setVendors),
      );
    } else if (activeTab === "developer") {
      tasks.push(safeRun("API Keys", () => settingsApi.listApiKeys(), setApiKeys));
    } else if (activeTab === "profile") {
      tasks.push(
        safeRun(
          "Customisation",
          async () => {
            const r = await fetchWithAuthRetry("/api/settings/customisation", DEFAULT_TENANT_ID);
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
          },
          (d) => {
            if (d) {
              setCustomForm({
                name: d.name ?? "",
                abn: d.abn ?? "",
                region: d.region ?? "ap-southeast-2",
                logoUrl: d.logoUrl ?? "",
                sidebarTitle: d.sidebarTitle ?? "FleetPulse",
                brandColor: d.brandColor ?? "#0B1E3B",
                defaultAppTier: d.defaultAppTier ?? "STANDARD",
              });
            }
          },
        ),
        safeRun(
          "Audit Logs",
          async () => {
            const r = await fetchWithAuthRetry("/api/settings/audit-logs", DEFAULT_TENANT_ID);
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
          },
          (d) => setAuditLogs(Array.isArray(d) ? d.slice(0, 20) : []),
        ),
        safeRun(
          "Invoices",
          async () => {
            const r = await fetchWithAuthRetry("/api/settings/invoices", DEFAULT_TENANT_ID);
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
          },
          (d) => setInvoices(Array.isArray(d) ? d : []),
        ),
      );
    }

    await Promise.all(tasks);
    if (errors.length > 0 && errors.length === tasks.length) {
      setTabError("Unable to load this settings section. Verify your session or API connection and retry.");
    } else if (errors.length > 0) {
      setTabError(`Some records failed to load (${errors.length}/${tasks.length}).`);
    }
    setTabLoading(false);
  }, [activeTab]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => (active ? refreshAll() : undefined));
    try {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab") as SettingsTab | null;
      const target = t && t in TAB_META ? TAB_META[t] : undefined;
      if (target && t !== activeTab) {
        router.replace(target.href);
      }
    } catch {
      // Ignore
    }
    return () => {
      active = false;
    };
  }, [refreshAll, activeTab, router]);

  const handleAddDraftPoint = useCallback((coord: [number, number]) => {
    setDraftPoints((prev) => [...prev, coord]);
  }, []);

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBulkCsv(String(reader.result ?? ""));
      setBulkRows(parsed);
      flash(`Parsed ${parsed.length} vehicle rows ready for preview.`);
    };
    reader.readAsText(file);
  };

  const downloadSampleCsv = () => {
    const sample = [
      "registrationNumber,name,companyName,branchName,make,model,imei",
      "NSW-981,Isuzu Urban Express #981,FleetPulse Logistics Pty Ltd,Sydney Metro Hub,Isuzu,NQR 87-190,864210060000981",
      "NSW-982,Volvo Corridor Rig #982,Pacific Linehaul Australia,Blacktown Logistics Hub,Volvo,FH16,864210060000982",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-bulk-vehicles-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputCls =
    "rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none";
  const btnPrimary =
    "inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50";

  const meta = TAB_META[activeTab];

  return (
    <AppShell title={meta.title} subtitle={meta.subtitle}>
      <div className="space-y-5">
        {notice && (
          <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {tabError && (
          <ErrorState
            title="Unable to load settings section"
            message={tabError}
            onRetry={() => void refreshAll()}
          />
        )}

        {tabLoading && activeTab !== "bulk" && <LoadingSkeleton rows={4} columns={4} />}

          {/* ═══ TAB 1: GENERAL ═══════════════════════════════════════════════ */}
          {activeTab === "general" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["users", `Users (${users.length})`],
                    ["objects", `Objects (${objects.length})`],
                    ["alerts", `Alert Rules (${alertRules.length})`],
                    ["drivers", `Drivers (${drivers.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setGeneralSub(key)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      generalSub === key
                        ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {generalSub === "users" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Portal Users
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createUser(newUser);
                      setNewUser({ name: "", email: "", role: "OPERATOR" });
                      await refreshAll();
                      flash("User saved.");
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      required
                      placeholder="Full Name"
                      value={newUser.name}
                      onChange={(e) =>
                        setNewUser({ ...newUser, name: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      required
                      type="email"
                      placeholder="Email"
                      value={newUser.email}
                      onChange={(e) =>
                        setNewUser({ ...newUser, email: e.target.value })
                      }
                      className={inputCls}
                    />
                    <select
                      value={newUser.role}
                      onChange={(e) =>
                        setNewUser({ ...newUser, role: e.target.value })
                      }
                      className={inputCls}
                    >
                      <option value="OWNER">OWNER</option>
                      <option value="MANAGER">MANAGER</option>
                      <option value="DISPATCHER">DISPATCHER</option>
                      <option value="DRIVER">DRIVER</option>
                      <option value="ADMIN">ADMIN</option>
                      <option value="OPERATOR">OPERATOR</option>
                    </select>
                    <button type="submit" className={btnPrimary}>
                      <Plus className="h-3.5 w-3.5" /> Add User
                    </button>
                  </form>

                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2">Name</th>
                        <th className="py-2">Email</th>
                        <th className="py-2">Role</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 font-medium text-slate-900">
                            {u.name}
                          </td>
                          <td className="py-2.5 text-slate-600">{u.email}</td>
                          <td className="py-2.5">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {u.role}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                await settingsApi.deleteUser(u.id);
                                await refreshAll();
                                flash("User removed.");
                              }}
                              className="text-rose-600 hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {generalSub === "objects" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Fleet Objects Editor
                    </h2>
                    <div className="flex gap-2">
                      <input
                        placeholder="Filter registration or hub..."
                        value={objectSearch}
                        onChange={(e) => setObjectSearch(e.target.value)}
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const list = await settingsApi.listObjects(objectSearch);
                          setObjects(list);
                        }}
                        className={btnPrimary}
                      >
                        Search
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfigCard(null);
                          setAddDeviceOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Device
                      </button>
                    </div>
                  </div>
                  {addDeviceOpen && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-[#0B1E3B]">Provision Real GPS Device Wizard</h3>
                        <button type="button" onClick={() => setAddDeviceOpen(false)} className="text-xs text-slate-500 underline cursor-pointer">Close</button>
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const res = await fetchWithAuthRetry("/api/settings/devices/provision", DEFAULT_TENANT_ID, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(deviceForm),
                          });
                          const data = await res.json();
                          if (!res.ok) {
                            flash(data.message ?? "Provisioning failed.");
                            return;
                          }
                          setConfigCard(data.configurationCard);
                          await refreshAll();
                          flash(`Device ${deviceForm.imei} provisioned (${data.engineSynced ? "synced with telemetry engine" : "queued locally"}).`);
                        }}
                        className="grid grid-cols-1 gap-2 sm:grid-cols-6"
                      >
                        <input required placeholder="Rego (e.g. NSW-990)" value={deviceForm.registrationNumber} onChange={(e) => setDeviceForm({ ...deviceForm, registrationNumber: e.target.value })} className={inputCls} />
                        <input required placeholder="Vehicle Name" value={deviceForm.name} onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })} className={inputCls} />
                        <input required placeholder="15-digit IMEI" value={deviceForm.imei} onChange={(e) => setDeviceForm({ ...deviceForm, imei: e.target.value })} className={inputCls} />
                        <select value={deviceForm.protocol} onChange={(e) => setDeviceForm({ ...deviceForm, protocol: e.target.value })} className={inputCls}>
                          <option value="teltonika">Teltonika FMB920 (5027)</option>
                          <option value="gt06">GT06 / Concox JM-LL01 (5023)</option>
                          <option value="gl200">Queclink GL200 / GV (5004)</option>
                          <option value="jt808">JT/T 808 Terminal (5015)</option>
                          <option value="fp-http">FleetPulse Location Protocol HTTP (5055)</option>
                        </select>
                        <input placeholder="APN (iot.1nce.net)" value={deviceForm.apn} onChange={(e) => setDeviceForm({ ...deviceForm, apn: e.target.value })} className={inputCls} />
                        <button type="submit" className={btnPrimary}>Provision &amp; Card</button>
                      </form>
                      {configCard && (
                        <div className="rounded-xl border border-slate-300 bg-white p-4 text-xs space-y-2">
                          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                            <span className="font-bold text-[#0B1E3B]">Printable Device Configuration Card — {configCard.hardware}</span>
                            <button type="button" onClick={() => window.print()} className="rounded bg-[#0B1E3B] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer">Print Card</button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <div><span className="text-slate-400">IMEI:</span> <strong className="font-mono">{configCard.imei}</strong></div>
                            <div><span className="text-slate-400">Server:</span> <strong className="font-mono">{configCard.serverHost}</strong></div>
                            <div><span className="text-slate-400">Port:</span> <strong className="font-mono">{configCard.port} ({configCard.transport})</strong></div>
                            <div><span className="text-slate-400">APN:</span> <strong className="font-mono">{configCard.apn}</strong></div>
                          </div>
                          <div className="rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300 space-y-1">
                            {configCard.smsCommands.map((cmd, i) => <div key={i}>{cmd}</div>)}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2">Rego</th>
                          <th className="py-2">Name</th>
                          <th className="py-2">Branch</th>
                          <th className="py-2">IMEI</th>
                          <th className="py-2">Status</th>
                          <th className="py-2 text-right">Immobilizer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {objects.map((v) => (
                          <tr key={v.id}>
                            <td className="py-2 font-mono font-semibold text-slate-900">
                              {v.registrationNumber}
                            </td>
                            <td className="py-2 text-slate-700">{v.name}</td>
                            <td className="py-2 text-slate-600">{v.branchName}</td>
                            <td className="py-2 font-mono text-slate-500">
                              {v.gpsDevice?.imei ?? "—"}
                            </td>
                            <td className="py-2">{v.status}</td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  await settingsApi.updateObject(v.id, {
                                    isImmobilized: !v.isImmobilized,
                                  });
                                  const refreshed =
                                    await settingsApi.listObjects(objectSearch);
                                  setObjects(refreshed);
                                  flash(
                                    `${v.registrationNumber} immobilizer set to ${!v.isImmobilized ? "ON" : "OFF"}.`,
                                  );
                                }}
                                className={`rounded px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                  v.isImmobilized
                                    ? "bg-rose-600 text-white"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {v.isImmobilized ? "ON" : "OFF"}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {generalSub === "alerts" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Alert Rule Toggles
                  </h2>
                  <div className="divide-y divide-slate-100">
                    {alertRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                            <Bell className="h-3.5 w-3.5 text-amber-600" />
                            {rule.name}
                            <span className="font-mono text-[10px] text-slate-400">
                              {rule.code}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Threshold: {rule.thresholdValue ?? "—"}{" "}
                            {rule.thresholdUnit ?? ""} &middot; Email:{" "}
                            {rule.notifyEmail ? "Yes" : "No"} &middot; SMS:{" "}
                            {rule.notifySms ? "Yes" : "No"}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await settingsApi.updateAlertRule(rule.id, { notifyEmail: !rule.notifyEmail });
                              await refreshAll();
                              flash(`Email channel toggled for ${rule.name}.`);
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-bold cursor-pointer ${rule.notifyEmail ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"}`}
                          >
                            Email
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await settingsApi.updateAlertRule(rule.id, { notifySms: !rule.notifySms });
                              await refreshAll();
                              flash(`SMS channel toggled for ${rule.name}.`);
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-bold cursor-pointer ${rule.notifySms ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-500"}`}
                          >
                            SMS
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetchWithAuthRetry(`/api/alerts/rules/${rule.id}/test-send`, DEFAULT_TENANT_ID, { method: "POST" });
                              if (res.ok) flash(`Test alert sent via SES/Twilio mock adapters for ${rule.name}.`);
                            }}
                            className="rounded border border-slate-300 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Test Send
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await settingsApi.updateAlertRule(rule.id, {
                                isEnabled: !rule.isEnabled,
                              });
                              await refreshAll();
                              flash(`Rule ${rule.name} updated.`);
                            }}
                            className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer ${
                              rule.isEnabled
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {rule.isEnabled ? "Enabled" : "Disabled"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {generalSub === "drivers" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Driver Roster
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createDriver(newDriver);
                      setNewDriver({
                        name: "",
                        phone: "",
                        licenseNumber: "",
                        licenseClass: "HC",
                        email: "",
                      });
                      await refreshAll();
                      flash("Driver added.");
                    }}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-6"
                  >
                    <input
                      required
                      placeholder="Driver Name"
                      value={newDriver.name}
                      onChange={(e) =>
                        setNewDriver({ ...newDriver, name: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      required
                      placeholder="Phone (+61...)"
                      value={newDriver.phone}
                      onChange={(e) =>
                        setNewDriver({ ...newDriver, phone: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      required
                      placeholder="License (NSW-HC-...)"
                      value={newDriver.licenseNumber}
                      onChange={(e) =>
                        setNewDriver({
                          ...newDriver,
                          licenseNumber: e.target.value,
                        })
                      }
                      className={inputCls}
                    />
                    <select
                      value={newDriver.licenseClass}
                      onChange={(e) =>
                        setNewDriver({
                          ...newDriver,
                          licenseClass: e.target.value,
                        })
                      }
                      className={inputCls}
                    >
                      <option value="LR">LR</option>
                      <option value="MR">MR</option>
                      <option value="HR">HR</option>
                      <option value="HC">HC</option>
                      <option value="MC">MC</option>
                    </select>
                    <input
                      placeholder="Email (optional)"
                      value={newDriver.email}
                      onChange={(e) =>
                        setNewDriver({ ...newDriver, email: e.target.value })
                      }
                      className={inputCls}
                    />
                    <button type="submit" className={btnPrimary}>
                      <Plus className="h-3.5 w-3.5" /> Add Driver
                    </button>
                  </form>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2">Name</th>
                          <th className="py-2">License</th>
                          <th className="py-2">Class</th>
                          <th className="py-2">Phone</th>
                          <th className="py-2">Vehicle</th>
                          <th className="py-2 text-right">Safety</th>
                          <th className="py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {drivers.map((d) => (
                          <tr key={d.id}>
                            <td className="py-2 font-medium text-slate-900">
                              {d.name}
                            </td>
                            <td className="py-2 font-mono text-slate-700">
                              {d.licenseNumber}
                            </td>
                            <td className="py-2">{d.licenseClass}</td>
                            <td className="py-2 text-slate-600">{d.phone}</td>
                            <td className="py-2 font-mono text-slate-600">
                              {d.assignedVehicle?.registrationNumber ?? "Unassigned"}
                            </td>
                            <td className="py-2 text-right font-semibold tabular-nums">
                              {d.safetyScore}/100
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  await settingsApi.deleteDriver(d.id);
                                  await refreshAll();
                                  flash("Driver archived.");
                                }}
                                className="text-rose-600 hover:underline cursor-pointer"
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ═══ TAB 2: MASTER ════════════════════════════════════════════════ */}
          {activeTab === "master" && (
            <div className="space-y-4">
              <ScheduleReportPanel />
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["announcements", "Announcements"],
                    ["reminders", "Reminders"],
                    ["rules", "Rules"],
                    ["utilization", "Utilization"],
                    ["expenses", "Expense Classification"],
                    ["trip", "Trip"],
                    ["command", "Send Command"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMasterSub(key)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      masterSub === key
                        ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {masterSub === "announcements" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Fleet Announcements
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createAnnouncement(newAnnouncement);
                      setNewAnnouncement({ title: "", message: "", audience: "ALL" });
                      await refreshAll();
                      flash("Announcement published.");
                    }}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-4"
                  >
                    <input
                      required
                      placeholder="Title"
                      value={newAnnouncement.title}
                      onChange={(e) =>
                        setNewAnnouncement({ ...newAnnouncement, title: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      required
                      placeholder="Message"
                      value={newAnnouncement.message}
                      onChange={(e) =>
                        setNewAnnouncement({ ...newAnnouncement, message: e.target.value })
                      }
                      className={`${inputCls} sm:col-span-2`}
                    />
                    <select
                      value={newAnnouncement.audience}
                      onChange={(e) => setNewAnnouncement({ ...newAnnouncement, audience: e.target.value })}
                      className={inputCls}
                    >
                      <option value="ALL_TENANTS">All Tenants</option>
                      <option value="TENANT">Current Tenant</option>
                      <option value="BRANCH">Sydney Metro Branch</option>
                      <option value="DRIVERS">Drivers Only</option>
                    </select>
                    <button type="submit" className={btnPrimary}>
                      <Plus className="h-3.5 w-3.5" /> Publish
                    </button>
                  </form>
                  <div className="divide-y divide-slate-100">
                    {announcements.map((a) => (
                      <div key={a.id} className="flex items-start justify-between py-3">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            {a.title}{" "}
                            <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                              {a.audience}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">{a.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await settingsApi.deleteAnnouncement(a.id);
                            await refreshAll();
                          }}
                          className="text-rose-600 hover:underline text-xs cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {masterSub === "reminders" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Service &amp; Compliance Reminders
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createReminder(newReminder);
                      setNewReminder({
                        title: "",
                        reminderType: "MAINTENANCE",
                        dueDate: new Date(Date.now() + 14 * 86400000)
                          .toISOString()
                          .slice(0, 10),
                      });
                      await refreshAll();
                      flash("Reminder scheduled.");
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      required
                      placeholder="Reminder Title"
                      value={newReminder.title}
                      onChange={(e) =>
                        setNewReminder({ ...newReminder, title: e.target.value })
                      }
                      className={`${inputCls} min-w-[240px]`}
                    />
                    <select
                      value={newReminder.reminderType}
                      onChange={(e) =>
                        setNewReminder({
                          ...newReminder,
                          reminderType: e.target.value,
                        })
                      }
                      className={inputCls}
                    >
                      <option value="MAINTENANCE">MAINTENANCE</option>
                      <option value="REGISTRATION">REGISTRATION</option>
                      <option value="COMPLIANCE">COMPLIANCE</option>
                    </select>
                    <input
                      type="date"
                      value={newReminder.dueDate}
                      onChange={(e) =>
                        setNewReminder({ ...newReminder, dueDate: e.target.value })
                      }
                      className={inputCls}
                    />
                    <button type="submit" className={btnPrimary}>
                      <Plus className="h-3.5 w-3.5" /> Add Reminder
                    </button>
                  </form>
                  <div className="divide-y divide-slate-100">
                    {reminders.map((r) => (
                      <div key={r.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">{r.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {r.reminderType} &middot; Due {r.dueDate.slice(0, 10)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await settingsApi.deleteReminder(r.id);
                            await refreshAll();
                          }}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {masterSub === "rules" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Master Operational Rules Summary
                  </h2>
                  <p className="text-xs text-slate-500">
                    Active tenant rule thresholds synced with General → Alert Rules ({alertRules.filter((r) => r.isEnabled).length} of {alertRules.length} enabled).
                  </p>
                  <ul className="mt-3 space-y-2 text-xs">
                    {alertRules.map((r) => (
                      <li
                        key={r.id}
                        className="flex justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                      >
                        <span className="font-medium text-slate-800">{r.name}</span>
                        <span className="font-mono text-slate-600">
                          {r.thresholdValue} {r.thresholdUnit} ({r.isEnabled ? "ACTIVE" : "PAUSED"})
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {masterSub === "utilization" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Utilization Target Benchmarks
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                    <div className="rounded-lg border border-slate-200 p-4">
                      <div className="text-slate-500">Target Shift Work Hours</div>
                      <div className="mt-1 text-xl font-bold text-slate-900">8.5 hrs / day</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-4">
                      <div className="text-slate-500">Idle Threshold Alert</div>
                      <div className="mt-1 text-xl font-bold text-slate-900">15 mins</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-4">
                      <div className="text-slate-500">Availability SLA</div>
                      <div className="mt-1 text-xl font-bold text-emerald-700">&ge; 80.0%</div>
                    </div>
                  </div>
                </section>
              )}

              {masterSub === "expenses" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Expense Classification Master
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createExpenseCategory(newExpenseCat);
                      setNewExpenseCat({ name: "", description: "" });
                      await refreshAll();
                      flash("Expense category created.");
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      required
                      placeholder="Category Name"
                      value={newExpenseCat.name}
                      onChange={(e) =>
                        setNewExpenseCat({ ...newExpenseCat, name: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      placeholder="Description"
                      value={newExpenseCat.description}
                      onChange={(e) =>
                        setNewExpenseCat({
                          ...newExpenseCat,
                          description: e.target.value,
                        })
                      }
                      className={`${inputCls} min-w-[240px]`}
                    />
                    <button type="submit" className={btnPrimary}>
                      <Plus className="h-3.5 w-3.5" /> Add Category
                    </button>
                  </form>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {expenseCategories.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-start justify-between rounded-lg border border-slate-200 p-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">{c.name}</div>
                          <p className="text-[11px] text-slate-500">{c.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await settingsApi.deleteExpenseCategory(c.id);
                            await refreshAll();
                          }}
                          className="text-rose-600 cursor-pointer"
                          aria-label={`Delete ${c.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {masterSub === "trip" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Trip Classification Rules
                  </h2>
                  <p className="text-xs text-slate-600">
                    Trips longer than 500m during Monday–Friday 06:00–19:00 AEST
                    are automatically tagged <strong>Business</strong>; weekend
                    and after-hours trips default to <strong>Private / Review</strong>.
                  </p>
                </section>
              )}

              {masterSub === "command" && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Send Remote Telemetry Command
                  </h2>
                  <p className="text-xs text-slate-500">
                    Dispatches signed device commands through the tenant-scoped
                    FleetPulse telemetry command proxy (<code>POST /api/telemetry/commands</code>).
                  </p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!cmdForm.vehicleId) return;
                      const res = await settingsApi.sendTelemetryCommand(cmdForm);
                      await refreshAll();
                      flash(
                        `Command "${res.commandType}" sent to ${res.registrationNumber} (${res.status}).`,
                      );
                    }}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-4"
                  >
                    <select
                      required
                      value={cmdForm.vehicleId}
                      onChange={(e) =>
                        setCmdForm({ ...cmdForm, vehicleId: e.target.value })
                      }
                      className={inputCls}
                    >
                      <option value="">Select Vehicle...</option>
                      {objects.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.registrationNumber} — {v.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={cmdForm.commandType}
                      onChange={(e) =>
                        setCmdForm({ ...cmdForm, commandType: e.target.value })
                      }
                      className={inputCls}
                    >
                      <option value="positionSingle">Request Immediate GPS Fix</option>
                      <option value="engineStop">Immobilize Engine (ON)</option>
                      <option value="engineResume">Resume Engine (OFF)</option>
                      <option value="rebootDevice">Reboot GPS Unit</option>
                    </select>
                    <input
                      placeholder="Operator audit note (optional)"
                      value={cmdForm.notes}
                      onChange={(e) =>
                        setCmdForm({ ...cmdForm, notes: e.target.value })
                      }
                      className={inputCls}
                    />
                    <button type="submit" className={btnPrimary}>
                      <Send className="h-3.5 w-3.5" /> Send Command
                    </button>
                  </form>
                </section>
              )}
            </div>
          )}

          {/* ═══ TAB 3: ADDRESS & GEOFENCE ════════════════════════════════════ */}
          {activeTab === "geofence" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Sydney Hub Geofences ({geofences.length})
                </h2>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (draftPoints.length < 3) {
                      flash("Click at least 3 points on the map to form a polygon.");
                      return;
                    }
                    await settingsApi.createGeofence({
                      ...newGeofence,
                      coordinates: draftPoints,
                    });
                    setDraftPoints([]);
                    setNewGeofence({ name: "", description: "", color: "#1D4ED8" });
                    await refreshAll();
                    flash("Geofence polygon saved to PostgreSQL.");
                  }}
                  className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="text-xs font-semibold text-slate-800">
                    New Polygon Geofence ({draftPoints.length} vertices)
                  </div>
                  <input
                    required
                    placeholder="Zone Name (e.g., Mascot South Gate)"
                    value={newGeofence.name}
                    onChange={(e) =>
                      setNewGeofence({ ...newGeofence, name: e.target.value })
                    }
                    className={`w-full ${inputCls}`}
                  />
                  <div className="flex gap-2">
                    <input
                      placeholder="Description"
                      value={newGeofence.description}
                      onChange={(e) =>
                        setNewGeofence({
                          ...newGeofence,
                          description: e.target.value,
                        })
                      }
                      className={`flex-1 ${inputCls}`}
                    />
                    <input
                      type="color"
                      aria-label="Geofence color"
                      value={newGeofence.color}
                      onChange={(e) =>
                        setNewGeofence({ ...newGeofence, color: e.target.value })
                      }
                      className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={draftPoints.length < 3}
                      className={btnPrimary}
                    >
                      Save Polygon
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftPoints([])}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 cursor-pointer"
                    >
                      Clear Vertices
                    </button>
                  </div>
                </form>

                <ul className="divide-y divide-slate-100 max-h-[260px] overflow-y-auto">
                  {geofences.map((g) => (
                    <li
                      key={g.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-3 w-3 rounded-sm shrink-0"
                          style={{ backgroundColor: g.color }}
                        />
                        <div className="truncate">
                          <div className="font-semibold text-slate-900 truncate">
                            {g.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {g.description ?? "Polygon Zone"}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await settingsApi.deleteGeofence(g.id);
                          await refreshAll();
                          flash(`Geofence "${g.name}" removed.`);
                        }}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4">
                <GeofenceMap
                  geofences={geofences}
                  draftPoints={draftPoints}
                  onAddPoint={handleAddDraftPoint}
                />
              </section>
            </div>
          )}

          {/* ═══ TAB 4: TECHNICAL ═════════════════════════════════════════════ */}
          {activeTab === "technical" && (
            <div className="space-y-5">
              {/* Technicians + Leave Management */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Field Technicians &amp; Leave Roster ({technicians.length})
                </h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await settingsApi.createTechnician(newTech);
                    setNewTech({
                      name: "",
                      email: "",
                      phone: "",
                      specialty: "GPS_INSTALLER",
                      region: "Sydney Metro",
                    });
                    await refreshAll();
                    flash("Technician added.");
                  }}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-6"
                >
                  <input
                    required
                    placeholder="Name"
                    value={newTech.name}
                    onChange={(e) => setNewTech({ ...newTech, name: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email"
                    value={newTech.email}
                    onChange={(e) => setNewTech({ ...newTech, email: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="Phone"
                    value={newTech.phone}
                    onChange={(e) => setNewTech({ ...newTech, phone: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    placeholder="Region"
                    value={newTech.region}
                    onChange={(e) => setNewTech({ ...newTech, region: e.target.value })}
                    className={inputCls}
                  />
                  <select
                    value={newTech.specialty}
                    onChange={(e) =>
                      setNewTech({ ...newTech, specialty: e.target.value })
                    }
                    className={inputCls}
                  >
                    <option value="GPS_INSTALLER">GPS Installer</option>
                    <option value="CANBUS_DIAGNOSTICS">CAN-Bus Diagnostics</option>
                    <option value="IMMOBILIZER_ELECTRICIAN">Auto Electrician</option>
                  </select>
                  <button type="submit" className={btnPrimary}>
                    <Plus className="h-3.5 w-3.5" /> Add Tech
                  </button>
                </form>

                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2">Technician</th>
                      <th className="py-2">Specialty</th>
                      <th className="py-2">Region</th>
                      <th className="py-2">Availability / Leave</th>
                      <th className="py-2 text-right">Toggle Leave</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {technicians.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 font-medium text-slate-900">
                          {t.name}{" "}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({t.code})
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-600">{t.specialty}</td>
                        <td className="py-2.5 text-slate-600">{t.region}</td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              t.availabilityStatus === "ON_LEAVE"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {t.availabilityStatus}
                          </span>
                          {t.leaveReason && (
                            <span className="ml-2 text-[11px] text-slate-500">
                              {t.leaveReason} ({t.leaveFrom?.slice(0, 10)} –{" "}
                              {t.leaveTo?.slice(0, 10)})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              const onLeave = t.availabilityStatus !== "ON_LEAVE";
                              await settingsApi.updateTechnicianLeave(t.id, {
                                availabilityStatus: onLeave ? "ON_LEAVE" : "AVAILABLE",
                                leaveFrom: onLeave ? new Date().toISOString() : null,
                                leaveTo: onLeave
                                  ? new Date(Date.now() + 5 * 86400000).toISOString()
                                  : null,
                                leaveReason: onLeave ? "Scheduled Leave" : null,
                              });
                              await refreshAll();
                              flash(`Updated leave status for ${t.name}.`);
                            }}
                            className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            {t.availabilityStatus === "ON_LEAVE"
                              ? "Mark Available"
                              : "Set On Leave"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {/* Technician Tasks */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Technician Dispatch Tasks ({techTasks.length})
                </h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await settingsApi.createTechnicianTask(newTask);
                    setNewTask((prev) => ({ ...prev, title: "" }));
                    await refreshAll();
                    flash("Technician task scheduled.");
                  }}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-5"
                >
                  <select
                    required
                    value={newTask.technicianId}
                    onChange={(e) =>
                      setNewTask({ ...newTask, technicianId: e.target.value })
                    }
                    className={inputCls}
                  >
                    <option value="">Assign Technician...</option>
                    {technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Task Description"
                    value={newTask.title}
                    onChange={(e) =>
                      setNewTask({ ...newTask, title: e.target.value })
                    }
                    className={`${inputCls} sm:col-span-2`}
                  />
                  <input
                    type="date"
                    value={newTask.scheduledFor}
                    onChange={(e) =>
                      setNewTask({ ...newTask, scheduledFor: e.target.value })
                    }
                    className={inputCls}
                  />
                  <button type="submit" className={btnPrimary}>
                    <Plus className="h-3.5 w-3.5" /> Assign Task
                  </button>
                </form>

                <div className="divide-y divide-slate-100">
                  {techTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center justify-between py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono text-[11px] text-slate-400 mr-2">
                          {task.code}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {task.title}
                        </span>
                        <span className="ml-2 text-slate-500">
                          &middot; {task.technician?.name ?? "Unassigned"} &middot;{" "}
                          {task.scheduledFor.slice(0, 10)}
                        </span>
                      </div>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {task.status}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ═══ TAB 5: BILLING ═══════════════════════════════════════════════ */}
          {activeTab === "billing" && (
            <div className="space-y-5">
              {/* Tariff Plans */}
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  FleetPulse SaaS Tariff Plans
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {tariffPlans.map((plan) => (
                    <div
                      key={plan.id}
                      className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-slate-900">
                            {plan.name}
                          </h3>
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                            Up to {plan.maxVehicles.toLocaleString()} units
                          </span>
                        </div>
                        <div className="mt-3 flex items-baseline gap-1 tabular-nums">
                          <span className="text-3xl font-bold text-slate-900">
                            A${plan.monthlyPriceAud}
                          </span>
                          <span className="text-xs text-slate-500">
                            / vehicle / mo
                          </span>
                        </div>
                        <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                          {(Array.isArray(plan.features) ? plan.features : []).map(
                            (feat) => (
                              <li key={feat} className="flex items-center gap-1.5">
                                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                {feat}
                              </li>
                            ),
                          )}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Parts Master + Vendors */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Parts Master ({parts.length})
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createPart({
                        sku: newPart.sku,
                        name: newPart.name,
                        category: newPart.category,
                        unitPriceAud: Number(newPart.unitPriceAud),
                        stockQuantity: Number(newPart.stockQuantity),
                      });
                      setNewPart({
                        sku: "",
                        name: "",
                        category: "TELEMATICS",
                        unitPriceAud: "95",
                        stockQuantity: "10",
                      });
                      await refreshAll();
                      flash("Part added to inventory.");
                    }}
                    className="grid grid-cols-2 gap-2 sm:grid-cols-5"
                  >
                    <input
                      required
                      placeholder="SKU"
                      value={newPart.sku}
                      onChange={(e) => setNewPart({ ...newPart, sku: e.target.value })}
                      className={inputCls}
                    />
                    <input
                      required
                      placeholder="Part Name"
                      value={newPart.name}
                      onChange={(e) => setNewPart({ ...newPart, name: e.target.value })}
                      className={`${inputCls} col-span-2`}
                    />
                    <input
                      type="number"
                      placeholder="AUD"
                      value={newPart.unitPriceAud}
                      onChange={(e) =>
                        setNewPart({ ...newPart, unitPriceAud: e.target.value })
                      }
                      className={inputCls}
                    />
                    <button type="submit" className={btnPrimary}>
                      Add
                    </button>
                  </form>

                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2">SKU</th>
                        <th className="py-2">Part</th>
                        <th className="py-2 text-right">Price (AUD)</th>
                        <th className="py-2 text-right">Stock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parts.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 font-mono font-semibold text-slate-900">
                            {p.sku}
                          </td>
                          <td className="py-2 text-slate-700">{p.name}</td>
                          <td className="py-2 text-right tabular-nums">
                            A${p.unitPriceAud.toFixed(2)}
                          </td>
                          <td className="py-2 text-right tabular-nums font-semibold">
                            {p.stockQuantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Approved Vendors ({vendors.length})
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await settingsApi.createVendor(newVendor);
                      setNewVendor({
                        name: "",
                        contactName: "",
                        email: "",
                        phone: "",
                        serviceType: "MAINTENANCE",
                      });
                      await refreshAll();
                      flash("Vendor registered.");
                    }}
                    className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                  >
                    <input
                      required
                      placeholder="Vendor Name"
                      value={newVendor.name}
                      onChange={(e) =>
                        setNewVendor({ ...newVendor, name: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      placeholder="Contact"
                      value={newVendor.contactName}
                      onChange={(e) =>
                        setNewVendor({ ...newVendor, contactName: e.target.value })
                      }
                      className={inputCls}
                    />
                    <input
                      placeholder="Phone"
                      value={newVendor.phone}
                      onChange={(e) =>
                        setNewVendor({ ...newVendor, phone: e.target.value })
                      }
                      className={inputCls}
                    />
                    <button type="submit" className={btnPrimary}>
                      Add Vendor
                    </button>
                  </form>

                  <div className="divide-y divide-slate-100">
                    {vendors.map((v) => (
                      <div key={v.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-slate-400" />
                            {v.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {v.contactName ?? "—"} &middot; {v.phone ?? "—"}
                          </div>
                        </div>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {v.serviceType}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ═══ TAB 6: BULK ACTION (CSV UPLOAD) ══════════════════════════════ */}
          {activeTab === "bulk" && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Bulk Object Update (CSV Upload)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload a CSV file to parse client-side, preview rows, and
                    upsert vehicles strictly into <code>tenant_fleetpulse_sydney</code> via{" "}
                    <code>POST /api/vehicles/bulk</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadSampleCsv}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Download Sample CSV
                </button>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center hover:border-[#1D4ED8]">
                <Upload className="h-6 w-6 text-slate-400" />
                <span className="mt-2 text-xs font-semibold text-slate-700">
                  Choose CSV file (registrationNumber, name, companyName, branchName, make, model, imei)
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFile}
                  className="sr-only"
                />
              </label>

              {bulkRows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Preview ({bulkRows.length} rows)
                    </span>
                    <button
                      type="button"
                      disabled={bulkSubmitting}
                      onClick={async () => {
                        setBulkSubmitting(true);
                        try {
                          const res = await settingsApi.bulkUpsertVehicles(bulkRows);
                          setBulkRows([]);
                          await refreshAll();
                          flash(
                            `Bulk upsert complete: ${res.upserted} of ${res.processed} vehicles updated.`,
                          );
                        } finally {
                          setBulkSubmitting(false);
                        }
                      }}
                      className={btnPrimary}
                    >
                      {bulkSubmitting ? "Uploading..." : `Upload ${bulkRows.length} Vehicles`}
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Registration</th>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Company</th>
                          <th className="px-3 py-2">Branch</th>
                          <th className="px-3 py-2">Make / Model</th>
                          <th className="px-3 py-2">IMEI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bulkRows.map((row, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-mono font-semibold">
                              {row.registrationNumber}
                            </td>
                            <td className="px-3 py-2">{row.name}</td>
                            <td className="px-3 py-2">{row.companyName}</td>
                            <td className="px-3 py-2">{row.branchName}</td>
                            <td className="px-3 py-2">
                              {row.make} {row.model}
                            </td>
                            <td className="px-3 py-2 font-mono">{row.imei}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ═══ TAB 7: DEVELOPER API KEYS ════════════════════════════════════ */}
          {activeTab === "developer" && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  Developer REST API Keys
                  <PrivacyLockBadge label="End-to-end encrypted & SHA-256 hashed" />
                </h2>
                <p className="text-xs text-slate-500">
                  Keys are hashed with SHA-256 before storage in PostgreSQL. Plain-text
                  secrets are displayed once at creation.
                </p>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const created = await settingsApi.createApiKey({
                    name: newKeyName,
                    scopes: ["read:fleet", "read:reports"],
                  });
                  setNewKeyName("");
                  setRevealedKey(created.plainTextKey ?? null);
                  setCopiedKey(false);
                  await refreshAll();
                  flash(`API key "${created.name}" generated.`);
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  required
                  placeholder="Key Name (e.g., ERP Sync Production)"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className={`${inputCls} min-w-[260px]`}
                />
                <button type="submit" className={btnPrimary}>
                  <KeyRound className="h-3.5 w-3.5" /> Generate API Key
                </button>
              </form>

              {revealedKey && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                    <Shield className="h-4 w-4 text-emerald-700" />
                    Copy your new secret key now — it will not be shown again
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded bg-white px-3 py-2 font-mono text-xs text-slate-900 border border-emerald-200">
                      {revealedKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(revealedKey);
                        setCopiedKey(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedKey ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              )}

              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2">Name</th>
                    <th className="py-2">Prefix</th>
                    <th className="py-2">Scopes</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {apiKeys.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No API keys generated yet for this tenant.
                      </td>
                    </tr>
                  ) : (
                    apiKeys.map((k) => (
                      <tr key={k.id}>
                        <td className="py-2.5 font-medium text-slate-900">
                          {k.name}
                        </td>
                        <td className="py-2.5 font-mono text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            {k.keyPrefix}••••••••
                            <PrivacyLockBadge />
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-500">
                          {k.scopes.join(", ")}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              k.revokedAt
                                ? "bg-rose-50 text-rose-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {k.revokedAt ? "Revoked" : "Active"}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          {!k.revokedAt && (
                            <button
                              type="button"
                              onClick={async () => {
                                await settingsApi.revokeApiKey(k.id);
                                await refreshAll();
                                flash(`API key "${k.name}" revoked.`);
                              }}
                              className="text-rose-600 hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          )}

          {/* ═══ TAB 8: PROFILE, CUSTOMISATION & AU COMPLIANCE ═══════════════ */}
          {activeTab === "profile" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Tenant Branding, Theme &amp; AU Compliance
                </h2>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">Appearance Mode</div>
                    <div className="text-slate-500">Persists to browser localStorage (fleetpulse_theme)</div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    {theme === "dark" ? "Switch to Light" : "Switch to Dark"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">Guided Setup Tour</div>
                    <div className="text-slate-600">Replay the 4-step walkthrough (Vehicles, Add Tracker, Geofence, Alerts)</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const raw = window.localStorage.getItem("fleetpulse_user");
                        const parsed = raw ? (JSON.parse(raw) as { email?: string }) : null;
                        window.localStorage.removeItem(`fleetpulse_tour_completed_${parsed?.email ?? "default"}`);
                        await fetchWithAuthRetry("/api/onboarding/tour", DEFAULT_TENANT_ID, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ step: 0, completed: false, skipped: false }),
                        });
                      } catch {
                        // Continue opening tour even if offline
                      }
                      window.dispatchEvent(new Event("fleetpulse:start-tour"));
                      router.push("/dashboard");
                    }}
                    className="rounded-lg border border-[#1D4ED8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                  >
                    Take tour again
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">Object Display Preferences</div>
                    <div className="text-slate-500">Configure map Tooltip Widget fields (26 options) and Object Tree Choose Columns</div>
                  </div>
                  <div className="flex gap-1.5">
                    <Link href="/tracking?config=tooltip" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-[#0B1E3B] hover:text-white">
                      Tooltip Widget
                    </Link>
                    <Link href="/tracking?config=columns" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-[#0B1E3B] hover:text-white">
                      Choose Columns
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">Application View Mode</div>
                    <div className="text-slate-500">Standard hides settings/pairing/developer tools; Premium shows full workspace</div>
                  </div>
                  <div className="flex gap-1.5">
                    {(["CUSTOMER_SIMPLE", "FULL"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={async () => {
                          try {
                            window.localStorage.setItem("fleetpulse_view_mode", m);
                            window.dispatchEvent(new Event("fleetpulse:viewmode"));
                            await fetchWithAuthRetry("/api/view-mode", DEFAULT_TENANT_ID, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ mode: m }),
                            });
                            flash(`Application view switched to ${m === "FULL" ? "Premium (Full)" : "Standard (Simple)"}.`);
                          } catch {
                            flash("Updated local view preference.");
                          }
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-[#0B1E3B] hover:text-white cursor-pointer"
                      >
                        {m === "CUSTOMER_SIMPLE" ? "Standard" : "Premium"}
                      </button>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await fetchWithAuthRetry("/api/settings/customisation", DEFAULT_TENANT_ID, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(customForm),
                    });
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({ message: "Validation failed" }));
                      flash(err.message ?? "Could not save customisation.");
                      return;
                    }
                    flash("Tenant customisation & ABN validated and saved.");
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Organisation Name</label>
                    <input value={customForm.name} onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })} className={`w-full ${inputCls}`} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Sidebar Title (White-Label)</label>
                      <input value={customForm.sidebarTitle} onChange={(e) => setCustomForm({ ...customForm, sidebarTitle: e.target.value })} className={`w-full ${inputCls}`} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Brand Accent Color</label>
                      <input type="color" value={customForm.brandColor} onChange={(e) => setCustomForm({ ...customForm, brandColor: e.target.value })} className="h-8 w-full rounded border border-slate-200 cursor-pointer" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Logo URL (S3 / CDN)</label>
                      <input placeholder="https://fleetpulse-docs.s3.ap-southeast-2.amazonaws.com/logo.png" value={customForm.logoUrl} onChange={(e) => setCustomForm({ ...customForm, logoUrl: e.target.value })} className={`w-full ${inputCls}`} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Default Region</label>
                      <select value={customForm.region} onChange={(e) => setCustomForm({ ...customForm, region: e.target.value })} className={`w-full ${inputCls}`}>
                        <option value="ap-southeast-2">Australia — Sydney (AUD · GST 10%)</option>
                        <option value="ap-south-np">Nepal — Kathmandu (NPR · VAT 13%)</option>
                        <option value="ap-south-1">India — Mumbai (INR · GST 18%)</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Australian Business Number (ABN)</label>
                      <input value={customForm.abn} onChange={(e) => setCustomForm({ ...customForm, abn: e.target.value })} placeholder="51 824 753 556" className={`w-full tabular-nums ${inputCls}`} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Default Application Tier</label>
                      <select value={customForm.defaultAppTier} onChange={(e) => setCustomForm({ ...customForm, defaultAppTier: e.target.value })} className={`w-full ${inputCls}`}>
                        <option value="STANDARD">Standard</option>
                        <option value="PREMIUM">Premium (BMS / E-Log / API)</option>
                      </select>
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                    <strong>Sydney Data Residency:</strong> All Australian tenant records, GPS pings, and NHVR work diaries are configured for <strong>ap-southeast-2 (Sydney)</strong> with 10% GST billing.
                  </div>
                  <button type="submit" className={btnPrimary}>Save Customisation</button>
                </form>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">AU Tax Invoices (10% GST)</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2">Invoice</th>
                      <th className="py-2">Plan</th>
                      <th className="py-2 text-right">Subtotal</th>
                      <th className="py-2 text-right">GST 10%</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2 font-mono font-semibold">{inv.invoiceNumber}</td>
                        <td className="py-2">{inv.tariffPlanName}</td>
                        <td className="py-2 text-right tabular-nums">A${inv.subtotalAud.toFixed(2)}</td>
                        <td className="py-2 text-right tabular-nums">A${inv.gstAud.toFixed(2)}</td>
                        <td className="py-2 text-right font-bold tabular-nums">A${inv.totalAud.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <h3 className="pt-3 text-sm font-semibold text-slate-900">Recent Audit Log</h3>
                <div className="max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
                  {auditLogs.map((a) => (
                    <div key={a.id} className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5">
                      <span><strong>{a.action}</strong> · {a.entity} ({a.userEmail ?? "system"})</span>
                      <span className="font-mono text-slate-400">{a.at.slice(0, 16).replace("T", " ")}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
      </div>
    </AppShell>
  );
}
