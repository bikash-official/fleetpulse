"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileUp, ShieldAlert, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

const CATEGORIES = [
  "DEVICE_OFFLINE",
  "NO_GPS",
  "WEAK_GPS",
  "NO_HEARTBEAT",
  "SIM_CONNECTIVITY",
  "LOW_SIGNAL",
  "INCORRECT_APN",
  "SERVER_CONFIG",
  "INCORRECT_PORT",
  "NO_TELEMETRY",
  "PROTOCOL_ERROR",
  "AUTH_FAILURE",
  "INVALID_PACKET",
  "DECODER_ERROR",
  "DUPLICATE_TELEMETRY",
  "DEVICE_CONFIG",
  "IGNITION_ISSUE",
  "FUEL_SENSOR_ISSUE",
  "BATTERY_ISSUE",
  "POWER_ISSUE",
  "TRANSMISSION_DELAY",
];

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  // Prevent CSV formula injection when opening diagnostic exports in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: Array<Array<unknown>>) {
  const text = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface DiagnosticResult {
  found: boolean;
  readOnly: boolean;
  range: { from: string; to: string };
  device?: {
    id: string;
    imeiMasked: string | null;
    model: string;
    protocol: string;
    isOnline: boolean;
    isFaulty: boolean;
    lastCommunicationAt: string | null;
    vehicle: { registrationNumber: string; name: string; status: string } | null;
  };
  sim?: { carrier: string; status: string; apn: string | null; iccidMasked: string | null; dataUsedMb: number; dataPlanMb: number } | null;
  telemetryStats?: { positionsCount: number; invalidGpsCount: number; errorLogsCount: number; outboxFailedCount: number };
  findings: Array<{ category: string; severity: "OK" | "WARN" | "CRITICAL"; summary: string; recommendation: string }>;
}

interface CsvResult {
  headers: string[];
  detectedMapping: Record<string, string | null>;
  totalRows: number;
  validRows: number;
  invalidRowsCount: number;
  duplicateRows: number;
  invalidRows: Array<{ line: number; reasons: string[] }>;
  preview: Array<Record<string, string>>;
}

export default function TroubleshootingPage() {
  const [identifier, setIdentifier] = useState("");
  const [windowKey, setWindowKey] = useState<"15m" | "1h" | "24h" | "7d">("24h");
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [csvText, setCsvText] = useState("");
  const [csvResult, setCsvResult] = useState<CsvResult | null>(null);
  const [diagResult, setDiagResult] = useState<DiagnosticResult | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("q");
      if (q) void Promise.resolve().then(() => setIdentifier(q));
    } catch {
      // Ignore
    }
  }, []);

  const toggleCat = (c: string) => {
    setSelectedCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setCsvResult(null);
  };

  const runCsvAnalyze = async () => {
    if (!csvText.trim()) return;
    setErr(null);
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const res = await fetch(`${API_BASE_URL}/api/troubleshooting/csv-analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({ csvContent: csvText }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr((body as { message?: string }).message ?? `CSV analysis failed (HTTP ${res.status})`);
      return;
    }
    setCsvResult(body as CsvResult);
  };

  const runDiagnostics = async () => {
    if (!identifier.trim()) {
      setErr("Enter an IMEI, SIM ICCID/number, device ID, vehicle plate, or model.");
      return;
    }
    setRunning(true);
    setErr(null);
    try {
      const now = Date.now();
      const msMap = { "15m": 15 * 60_000, "1h": 3_600_000, "24h": 24 * 3_600_000, "7d": 7 * 24 * 3_600_000 };
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/troubleshooting/diagnose`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          identifier: identifier.trim(),
          from: new Date(now - msMap[windowKey]).toISOString(),
          to: new Date(now).toISOString(),
          categories: selectedCats,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr((body as { message?: string }).message ?? `Diagnostics failed (HTTP ${res.status})`);
        return;
      }
      setDiagResult(body as DiagnosticResult);
    } catch {
      setErr("Unable to reach FleetPulse backend troubleshooting API.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <AppShell title="Troubleshooting Centre" subtitle="Read-only 5-step device diagnostics, connectivity inspection & CSV analyzer">
      <PageHeader
        breadcrumbs={[{ label: "Devices", href: "/devices" }, { label: "Troubleshooting" }]}
        title="Troubleshooting Centre"
        description="Read-only diagnostics: never modifies device settings or sends outbound hardware commands."
      />

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Steps 1-3 */}
        <section className="fp-card space-y-4 p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Wrench className="h-4 w-4 text-[#1D4ED8]" /> Steps 1–3 · Device, Range & Issue Categories
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold">1. Select Device (IMEI, SIM, Device ID, Plate, or Model)</label>
              <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="e.g. NSW-001 or 35209308..." className="w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </div>

            <div>
              <label className="mb-1 block font-semibold">2. Time Range</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ["15m", "Last 15 min"],
                  ["1h", "Last Hour"],
                  ["24h", "Last 24 Hours"],
                  ["7d", "Last 7 Days"],
                ] as const).map(([k, lbl]) => (
                  <button key={k} type="button" onClick={() => setWindowKey(k)} className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${windowKey === k ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold">3. Filter Issue Categories (optional)</label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" onClick={() => toggleCat(c)} className={`rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer ${selectedCats.includes(c) ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]" : "border-slate-200 text-slate-600"}`}>
                    {c.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" disabled={running} onClick={() => void runDiagnostics()} className="w-full rounded-lg bg-[#0B1E3B] py-2.5 text-xs font-semibold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer">
              {running ? "Running Read-Only Diagnostics..." : "Step 5 · Run Diagnostic Report"}
            </button>
          </div>
        </section>

        {/* Step 4: CSV Upload */}
        <section className="fp-card space-y-3 p-5 text-xs">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-500">
            <FileUp className="h-4 w-4 text-[#0EA5E9]" /> Step 4 · Upload Diagnostic CSV (Optional)
          </div>
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center hover:border-[#1D4ED8] dark:border-[#1E3354] dark:bg-[#10213A]"
          >
            <FileUp className="mb-1 h-6 w-6 text-slate-400" />
            <span className="font-semibold">Drag & drop CSV log or click to browse</span>
            <span className="mt-0.5 text-[10.5px] text-slate-500">Max 1,000 rows · auto-maps imei, timestamp, latitude, longitude, speed, errorCode</span>
            <input type="file" accept=".csv,text/csv" onChange={(e) => void handleFile(e.target.files?.[0])} className="hidden" />
          </label>
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={4}
            placeholder="imei,timestamp,latitude,longitude,speed&#10;352093089999001,2026-12-27T01:00:00Z,-33.8688,151.2093,55"
            className="w-full rounded-lg border p-2 font-mono text-[11px] dark:border-[#1E3354] dark:bg-[#10213A]"
          />
          <button type="button" onClick={() => void runCsvAnalyze()} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:bg-slate-50 cursor-pointer">
            Validate & Preview CSV
          </button>

          {csvResult && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#1E3354] dark:bg-[#10213A]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-3 font-semibold tabular-nums">
                  <span>Rows: {csvResult.totalRows}</span>
                  <span className="text-emerald-700">Valid: {csvResult.validRows}</span>
                  <span className="text-red-700">Invalid: {csvResult.invalidRowsCount}</span>
                  <span className="text-amber-700">Duplicates: {csvResult.duplicateRows}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv("fleetpulse-csv-validation.csv", [
                      ["Line", "Issues"],
                      ...csvResult.invalidRows.map((r) => [r.line, r.reasons.join(" ")]),
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <Download className="h-3 w-3" /> Export Issues
                </button>
              </div>
              {csvResult.invalidRows.length > 0 && (
                <ul className="max-h-28 overflow-y-auto space-y-1 text-[10.5px] text-red-700">
                  {csvResult.invalidRows.map((r) => (
                    <li key={r.line}>Line {r.line}: {r.reasons.join(" ")}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Step 5: Report */}
      {diagResult && (
        <section className="fp-card space-y-4 p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 dark:border-[#1E3354]">
            <div>
              <h2 className="text-sm font-bold">Diagnostic Report {diagResult.readOnly ? "· Read-Only" : ""}</h2>
              <p className="text-[11px] text-slate-500">
                Window: {diagResult.range.from.slice(0, 19).replace("T", " ")} → {diagResult.range.to.slice(0, 19).replace("T", " ")} UTC
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {diagResult.device && (
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {diagResult.device.vehicle?.registrationNumber ?? "Unassigned"} · {diagResult.device.model} ({diagResult.device.protocol}) · IMEI {diagResult.device.imeiMasked}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  downloadCsv(`fleetpulse-diagnostics-${diagResult.device?.vehicle?.registrationNumber ?? "device"}.csv`, [
                    ["Category", "Severity", "Summary", "Recommendation", "WindowFrom", "WindowTo"],
                    ...diagResult.findings.map((f) => [
                      f.category,
                      f.severity,
                      f.summary,
                      f.recommendation,
                      diagResult.range.from,
                      diagResult.range.to,
                    ]),
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Download CSV
              </button>
            </div>
          </div>

          {diagResult.telemetryStats && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
              <div className="rounded-lg border p-3 dark:border-[#1E3354]"><span className="text-[10px] text-slate-500">Positions</span><div className="text-lg font-bold">{diagResult.telemetryStats.positionsCount}</div></div>
              <div className="rounded-lg border p-3 dark:border-[#1E3354]"><span className="text-[10px] text-slate-500">Invalid GPS</span><div className="text-lg font-bold">{diagResult.telemetryStats.invalidGpsCount}</div></div>
              <div className="rounded-lg border p-3 dark:border-[#1E3354]"><span className="text-[10px] text-slate-500">Error Logs</span><div className="text-lg font-bold">{diagResult.telemetryStats.errorLogsCount}</div></div>
              <div className="rounded-lg border p-3 dark:border-[#1E3354]"><span className="text-[10px] text-slate-500">Outbox Failed</span><div className="text-lg font-bold">{diagResult.telemetryStats.outboxFailedCount}</div></div>
            </div>
          )}

          <div className="space-y-2">
            {diagResult.findings.map((f, idx) => (
              <div
                key={`${f.category}-${idx}`}
                className={`flex items-start gap-2.5 rounded-lg border p-3 ${
                  f.severity === "CRITICAL"
                    ? "border-red-200 bg-red-50 text-red-950"
                    : f.severity === "WARN"
                      ? "border-amber-200 bg-amber-50 text-amber-950"
                      : "border-emerald-200 bg-emerald-50 text-emerald-950"
                }`}
              >
                {f.severity === "CRITICAL" ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                ) : f.severity === "WARN" ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <div>
                  <div className="font-bold">{f.category.replace(/_/g, " ")} — {f.summary}</div>
                  <div className="mt-0.5 text-[11px] opacity-90">{f.recommendation}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </AppShell>
  );
}
