"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import {
  BatteryCharging,
  Check,
  Copy,
  FileText,
  Fuel,
  Gauge,
  Lock,
  MapPin,
  Navigation,
  Play,
  Radio,
  ShieldAlert,
  Thermometer,
  Unlock,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { API_BASE_URL, getAuthHeaders, type TrackingVehicle, type VehicleStatus } from "@/lib/api";
import { maskImei, resolveHeading } from "@/lib/map-markers";

const STATUS_DOT: Record<VehicleStatus, string> = {
  RUNNING: "bg-[#22c55e]",
  IDLE: "bg-[#f59e0b]",
  STOPPED: "bg-[#ef4444]",
  INACTIVE: "bg-[#64748b]",
  NO_DATA: "bg-[#94a3b8]",
};

type DrawerTab =
  | "overview"
  | "trip"
  | "location"
  | "device"
  | "fuel"
  | "sensors"
  | "security"
  | "docs";

interface VehicleDetailPayload {
  vehicle?: {
    id: string;
    registrationNumber: string;
    name: string;
    make?: string | null;
    model?: string | null;
    year?: number | null;
    vin?: string | null;
    fuelType?: string;
    tankCapacityL?: number | null;
    odometerKm?: number;
    vehicleGroup?: string | null;
    gpsDevice?: {
      model?: string | null;
      protocol?: string | null;
      imei?: string | null;
      isOnline?: boolean;
      isFaulty?: boolean;
      lastCommunicationAt?: string | null;
      createdAt?: string | null;
    } | null;
    drivers?: Array<{ id: string; name: string; phone?: string | null }>;
    trips?: Array<{ id: string; code: string; startAt: string; endAt: string | null; distanceKm: number; maxSpeed: number; avgSpeed: number; classification: string }>;
    alerts?: Array<{ id: string; title?: string; message?: string; severity: string; occurredAt: string }>;
    technicianTasks?: Array<{ id: string; title: string; status: string; scheduledFor: string }>;
  };
  documents?: Array<{ id: string; title?: string; docType?: string; expiryDate?: string | null }>;
}

const jsonFetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-1.5 last:border-b-0 dark:border-[#1E3354]">
      <span className="text-[11px] text-slate-500">{label}</span>
      <span className={`text-right text-[11px] font-semibold text-slate-900 dark:text-slate-100 ${mono ? "font-mono" : ""}`}>
        {value}
      </span>
    </div>
  );
}

interface VehicleDetailsDrawerProps {
  vehicle: TrackingVehicle | null;
  onClose: () => void;
  onVehicleMutated?: () => void;
}

export function VehicleDetailsDrawer({ vehicle, onClose, onVehicleMutated }: VehicleDetailsDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("overview");
  const [copied, setCopied] = useState(false);
  const [confirmCmd, setConfirmCmd] = useState<"engineStop" | "engineResume" | null>(null);
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [submittingCmd, setSubmittingCmd] = useState(false);

  const id = vehicle?.id ?? null;
  const { data: detail } = useSWR<VehicleDetailPayload>(
    id && !id.startsWith("fallback-") ? `/api/vehicles/${id}` : null,
    jsonFetcher,
  );
  const { data: bmsLatest } = useSWR<{ socPct?: number; sohPct?: number; voltage?: number; maxTempC?: number; cellDeltaMv?: number }>(
    id && !id.startsWith("fallback-") ? `/api/bms/latest?vehicleId=${id}` : null,
    jsonFetcher,
  );
  const { data: fuelLatest } = useSWR<{ type?: string; source?: string; liters?: number; costAud?: number }>(
    id && !id.startsWith("fallback-") ? `/api/fuel/latest/${id}` : null,
    jsonFetcher,
  );
  const { data: obdLatest } = useSWR<{ rpm?: number; engineTempC?: number; batteryVoltage?: number; dtcCodes?: string[] }>(
    id && !id.startsWith("fallback-") ? `/api/obd/latest/${id}` : null,
    jsonFetcher,
  );
  const { data: tyresData } = useSWR<{ items?: Array<{ id: string; serialNumber: string; position: string; pressurePsi: number | null; temperatureC: number | null }> }>(
    id && !id.startsWith("fallback-") ? `/api/tyres?vehicleId=${id}` : null,
    jsonFetcher,
  );

  if (!vehicle) return null;

  const vMeta = detail?.vehicle;
  const latestTrip = vMeta?.trips?.[0] ?? null;
  const driver = vMeta?.drivers?.[0] ?? null;

  const copyCoords = async () => {
    const txt = `${vehicle.latitude.toFixed(6)}, ${vehicle.longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const sendSecurityCommand = async (reason?: string) => {
    if (!confirmCmd) return;
    setSubmittingCmd(true);
    setCmdFeedback(null);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/telemetry/commands`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          vehicleId: vehicle.id,
          commandType: confirmCmd,
          notes: reason ? `${confirmCmd}: ${reason}` : `Submitted from Live Tracking drawer (${confirmCmd})`,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCmdFeedback(`Command rejected (HTTP ${res.status}): ${(body as { message?: string }).message ?? "Unauthorized or unavailable."}`);
      } else {
        const status = (body as { status?: string; engineDispatched?: boolean }).status ?? "QUEUED_LOCAL";
        const dispatched = Boolean((body as { engineDispatched?: boolean }).engineDispatched);
        setCmdFeedback(
          dispatched
            ? `Command submitted to telemetry engine (status: ${status}). Waiting for hardware ACK — vehicle state is NOT guaranteed changed yet.`
            : `Command queued locally (status: ${status}, hardware dispatch: NOT executed). Connect verified telemetry engine to send live relay commands.`,
        );
        onVehicleMutated?.();
      }
    } catch {
      setCmdFeedback("Unable to reach FleetPulse command API. No command was sent.");
    } finally {
      setSubmittingCmd(false);
      setConfirmCmd(null);
    }
  };

  const tabs: Array<{ id: DrawerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "Overview", icon: Navigation },
    { id: "trip", label: "Trip", icon: Gauge },
    { id: "location", label: "Location", icon: MapPin },
    { id: "device", label: "Device", icon: Radio },
    { id: "fuel", label: "Fuel", icon: Fuel },
    { id: "sensors", label: "Sensors", icon: BatteryCharging },
    { id: "security", label: "Security", icon: ShieldAlert },
    { id: "docs", label: "Docs", icon: FileText },
  ];

  return (
    <>
      <aside
        aria-label={`Vehicle details for ${vehicle.registrationNumber}`}
        className="absolute top-3 right-3 bottom-3 z-40 flex w-[calc(100%-1.5rem)] max-w-[400px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/97 shadow-2xl backdrop-blur-md dark:border-[#1E3354] dark:bg-[#0B182C]/97"
      >
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-[#0B1E3B] px-4 py-3 text-white dark:border-[#1E3354]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[vehicle.status]}`} />
              <h2 className="truncate font-mono text-sm font-bold">{vehicle.registrationNumber}</h2>
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase">
                {vehicle.status}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-sky-200">{vehicle.name}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link
              href={`/playback?vehicleId=${encodeURIComponent(vehicle.id)}`}
              title="Open Trip Playback"
              className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-blue-600"
            >
              <Play className="h-3 w-3" /> Playback
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close vehicle details"
              className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-slate-50 p-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  tab === t.id
                    ? "bg-[#0B1E3B] text-white"
                    : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-[#183155]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {tab === "overview" && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <span className="text-[10px] text-slate-500">Speed</span>
                  <div className="text-lg font-bold tabular-nums">{vehicle.speedKmh.toFixed(0)} km/h</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <span className="text-[10px] text-slate-500">Heading</span>
                  <div className="text-lg font-bold tabular-nums">
                    {(() => {
                      const h = resolveHeading(vehicle.heading, vehicle.status, vehicle.speedKmh, vehicle.lastPositionAt);
                      return h !== null ? `${Math.round(h)}°` : "N/A";
                    })()}
                  </div>
                </div>
              </div>
              <Row label="Company" value={vehicle.companyName} />
              <Row label="Branch" value={vehicle.branchName} />
              <Row label="Vehicle Group" value={vehicle.vehicleGroup ?? vMeta?.vehicleGroup ?? "Unassigned"} />
              <Row label="Make / Model" value={[vehicle.make ?? vMeta?.make, vehicle.model ?? vMeta?.model].filter(Boolean).join(" ") || "N/A"} />
              <Row label="Year" value={String(vehicle.year ?? vMeta?.year ?? "N/A")} />
              <Row label="VIN / Chassis" value={vehicle.vin ?? vMeta?.vin ?? "N/A"} mono />
              <Row label="Fuel Type" value={vehicle.fuelType ?? vMeta?.fuelType ?? "N/A"} />
              <Row label="Assigned Driver" value={driver?.name ?? "Unassigned"} />
              <Row label="Driver Mobile" value={driver?.phone ?? "N/A"} mono />
              <Row label="Last Updated" value={vehicle.lastPositionAt ? vehicle.lastPositionAt.slice(0, 19).replace("T", " ") + " UTC" : "N/A"} mono />
            </div>
          )}

          {tab === "trip" && (
            <div className="space-y-2">
              <Row label="Current Speed" value={`${vehicle.speedKmh.toFixed(1)} km/h`} />
              <Row label="Odometer" value={typeof (vehicle.odometerKm ?? vMeta?.odometerKm) === "number" ? `${(vehicle.odometerKm ?? vMeta?.odometerKm ?? 0).toLocaleString()} km` : "N/A"} />
              <Row label="Ignition State" value={vehicle.status === "RUNNING" || vehicle.status === "IDLE" ? "ON (inferred from status)" : vehicle.status === "NO_DATA" ? "N/A" : "OFF"} />
              <Row label="Last Trip Code" value={latestTrip?.code ?? "N/A"} mono />
              <Row label="Last Trip Distance" value={latestTrip ? `${latestTrip.distanceKm.toFixed(1)} km` : "N/A"} />
              <Row label="Avg / Max Speed" value={latestTrip ? `${latestTrip.avgSpeed.toFixed(0)} / ${latestTrip.maxSpeed.toFixed(0)} km/h` : "N/A"} />
              <Row label="Trip Status" value={latestTrip?.classification ?? "N/A"} />
              <Link href={`/playback?vehicleId=${encodeURIComponent(vehicle.id)}`} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] py-2 text-xs font-semibold text-white hover:bg-[#16335F]">
                <Play className="h-3.5 w-3.5" /> Open Full Route Playback
              </Link>
            </div>
          )}

          {tab === "location" && (
            <div className="space-y-2">
              <Row label="Latitude" value={vehicle.latitude.toFixed(6)} mono />
              <Row label="Longitude" value={vehicle.longitude.toFixed(6)} mono />
              <Row label="Branch / Hub" value={vehicle.branchName} />
              <Row label="GPS Accuracy" value="N/A (not reported in summary payload)" />
              <Row label="Last GPS Fix" value={vehicle.lastPositionAt ? vehicle.lastPositionAt.slice(0, 19).replace("T", " ") + " UTC" : "N/A"} mono />
              <Row label="Geofence Check" value="Toggle geofence overlay on map" />
              <button
                type="button"
                onClick={() => void copyCoords()}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Coordinates Copied" : "Copy Lat/Lon Location"}
              </button>
            </div>
          )}

          {tab === "device" && (
            <div className="space-y-2">
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                Sensitive device identifiers (IMEI / SIM) are masked. Full values require authorized inventory access.
              </p>
              <Row label="Device Model" value={vehicle.deviceModel ?? vMeta?.gpsDevice?.model ?? "N/A"} />
              <Row label="Protocol" value={vehicle.protocol ?? vMeta?.gpsDevice?.protocol ?? "N/A"} mono />
              <Row label="IMEI (Masked)" value={maskImei(vehicle.imei ?? vMeta?.gpsDevice?.imei)} mono />
              <Row label="SIM (Masked)" value={vehicle.simMasked ?? "N/A"} mono />
              <Row label="Connection" value={vehicle.isFaulty ? "FAULTY" : vehicle.isOnline || vMeta?.gpsDevice?.isOnline ? "ONLINE" : "OFFLINE"} />
              <Row label="Last Comm." value={vMeta?.gpsDevice?.lastCommunicationAt ? vMeta.gpsDevice.lastCommunicationAt.slice(0, 19).replace("T", " ") + " UTC" : "N/A"} mono />
              <Row label="GSM / Cell ID / Firmware" value="N/A (device-dependent telemetry)" />
              <div className="flex gap-2 pt-2">
                <Link href={`/troubleshooting?q=${encodeURIComponent(vehicle.registrationNumber)}`} className="flex-1 rounded-lg bg-[#0B1E3B] py-1.5 text-center text-[11px] font-semibold text-white">
                  Diagnose Device
                </Link>
                <Link href="/devices/mapping" className="flex-1 rounded-lg border border-slate-200 py-1.5 text-center text-[11px] font-semibold dark:border-[#1E3354]">
                  Protocol Map
                </Link>
              </div>
            </div>
          )}

          {tab === "fuel" && (
            <div className="space-y-2">
              <Row label="Fuel Type" value={vehicle.fuelType ?? vMeta?.fuelType ?? "N/A"} />
              <Row label="Tank Capacity" value={vehicle.tankCapacityL ?? vMeta?.tankCapacityL ? `${vehicle.tankCapacityL ?? vMeta?.tankCapacityL} L` : "N/A"} />
              <Row label="Last Fuel Event" value={fuelLatest ? `${fuelLatest.type ?? "LOG"} (${fuelLatest.source ?? "MANUAL"})` : "N/A"} />
              <Row label="Last Litres" value={fuelLatest?.liters !== undefined ? `${fuelLatest.liters} L` : "N/A"} />
              <Row label="Last Cost" value={fuelLatest?.costAud !== undefined ? `A$${fuelLatest.costAud.toFixed(2)}` : "N/A"} />
              <Row label="OBD RPM" value={obdLatest?.rpm !== undefined ? String(obdLatest.rpm) : "N/A"} />
              <Row label="Engine Temp" value={obdLatest?.engineTempC !== undefined ? `${obdLatest.engineTempC}°C` : "N/A"} />
              <Row label="Battery Voltage" value={obdLatest?.batteryVoltage !== undefined ? `${obdLatest.batteryVoltage} V` : "N/A"} />
              <Row label="DTC Codes" value={obdLatest?.dtcCodes?.length ? obdLatest.dtcCodes.join(", ") : "None / N/A"} />
            </div>
          )}

          {tab === "sensors" && (
            <div className="space-y-3">
              <div>
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  <BatteryCharging className="h-3.5 w-3.5 text-[#22c55e]" /> EV Battery (BMS)
                </div>
                {bmsLatest ? (
                  <div className="rounded-lg border border-slate-200 p-2.5 dark:border-[#1E3354]">
                    <Row label="SOC / SOH" value={`${bmsLatest.socPct ?? "N/A"}% / ${bmsLatest.sohPct ?? "N/A"}%`} />
                    <Row label="Pack Voltage" value={bmsLatest.voltage !== undefined ? `${bmsLatest.voltage} V` : "N/A"} />
                    <Row label="Max Cell Temp" value={bmsLatest.maxTempC !== undefined ? `${bmsLatest.maxTempC}°C` : "N/A"} />
                    <Row label="Cell Delta" value={bmsLatest.cellDeltaMv !== undefined ? `${bmsLatest.cellDeltaMv} mV` : "N/A"} />
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">N/A — no EV BMS telemetry reported for this unit.</p>
                )}
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  <Thermometer className="h-3.5 w-3.5 text-[#0EA5E9]" /> Mounted Tyres (TPMS)
                </div>
                {(tyresData?.items?.length ?? 0) > 0 ? (
                  <div className="space-y-1">
                    {tyresData!.items!.map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                        <span className="font-mono text-[10.5px] font-semibold">{t.serialNumber} · {t.position}</span>
                        <span className="text-[10.5px] tabular-nums">
                          {t.pressurePsi !== null ? `${t.pressurePsi} PSI` : "N/A"} · {t.temperatureC !== null ? `${t.temperatureC}°C` : "N/A"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">N/A — no tyres mounted yet. Assign in <Link href="/tyres" className="text-[#1D4ED8] underline">Tyre Management</Link>.</p>
                )}
              </div>
            </div>
          )}

          {tab === "security" && (
            <div className="space-y-3">
              <Row label="Immobilizer State" value={vehicle.isImmobilized ? "IMMOBILIZED (ON)" : "NORMAL (OFF)"} />
              <Row label="Door / Panic Sensor" value="N/A (requires DIN sensor wiring)" />
              <Row label="Open Alerts Count" value={String(vehicle.alertsCount)} />
              <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[10.5px] text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
                Remote immobilization is strictly audited and requires hardware ACK. FleetPulse never marks a command successful merely because it was submitted.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submittingCmd}
                  onClick={() => setConfirmCmd("engineStop")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#b91c1c] py-2 text-[11px] font-semibold text-white hover:bg-red-800 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" /> Immobilize
                </button>
                <button
                  type="button"
                  disabled={submittingCmd}
                  onClick={() => setConfirmCmd("engineResume")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#15803d] py-2 text-[11px] font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  <Unlock className="h-3.5 w-3.5" /> Release
                </button>
              </div>
              {cmdFeedback && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
                  {cmdFeedback}
                </div>
              )}
            </div>
          )}

          {tab === "docs" && (
            <div className="space-y-3">
              <div>
                <div className="mb-1 text-[11px] font-bold">Driver Assignment</div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {driver ? `${driver.name} (${driver.phone ?? "No phone"})` : "No active driver assigned."}
                </p>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-bold">Vehicle Documents ({detail?.documents?.length ?? 0})</div>
                {(detail?.documents?.length ?? 0) === 0 ? (
                  <p className="text-[11px] text-slate-500">No documents attached. Upload via <Link href="/documents" className="text-[#1D4ED8] underline">Documents</Link>.</p>
                ) : (
                  <div className="space-y-1">
                    {detail!.documents!.map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                        <span>{d.title ?? d.docType ?? "Document"}</span>
                        <span className="font-mono text-[10px] text-slate-500">{d.expiryDate ? d.expiryDate.slice(0, 10) : "—"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="mb-1 text-[11px] font-bold">Maintenance Tasks ({vMeta?.technicianTasks?.length ?? 0})</div>
                {(vMeta?.technicianTasks?.length ?? 0) === 0 ? (
                  <p className="text-[11px] text-slate-500">No open maintenance tasks.</p>
                ) : (
                  <div className="space-y-1">
                    {vMeta!.technicianTasks!.map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                        <span className="truncate">{t.title}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-[#10213A]">{t.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>

      <ConfirmDialog
        open={confirmCmd !== null}
        title={confirmCmd === "engineStop" ? `Submit Immobilize Command (${vehicle.registrationNumber})?` : `Submit Release Command (${vehicle.registrationNumber})?`}
        description="This submits an audited relay command request. Never immobilize a moving vehicle. Completion depends on verified hardware ACK."
        confirmLabel={confirmCmd === "engineStop" ? "Submit Immobilize" : "Submit Release"}
        destructive={confirmCmd === "engineStop"}
        requireReason
        onClose={() => setConfirmCmd(null)}
        onConfirm={(reason) => void sendSecurityCommand(reason)}
      />
    </>
  );
}
