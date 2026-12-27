"use client";

import { useState } from "react";
import { MapPin, X } from "lucide-react";
import { GeofenceMap } from "@/components/GeofenceMap";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import type { GeofenceRecord } from "@/lib/fleet-api";

interface GeofenceModalProps {
  open: boolean;
  geofences: GeofenceRecord[];
  onClose: () => void;
  onSaved: () => void;
}

export function GeofenceModal({ open, geofences, onClose, onSaved }: GeofenceModalProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("DEPOT");
  const [access, setAccess] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [group, setGroup] = useState("General");
  const [type, setType] = useState<"POLYGON" | "CIRCLE">("POLYGON");
  const [contactNo, setContactNo] = useState("");
  const [color, setColor] = useState("#1D4ED8");
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Zone name is required.");
      return;
    }
    if (draftPoints.length < (type === "POLYGON" ? 3 : 1)) {
      setErr(type === "POLYGON" ? "Place at least 3 vertices on the map." : "Click a center point on the map.");
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const coords = type === "POLYGON" ? [...draftPoints, draftPoints[0]] : draftPoints;
      const res = await fetch(`${API_BASE_URL}/api/settings/geofences`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: name.trim(),
          type,
          color,
          coordinates: coords,
          description: JSON.stringify({ category, access, group, contactNo }),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setName("");
      setDraftPoints([]);
      setContactNo("");
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Failed to save geofence.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Create Geofence"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1E3354] dark:bg-[#0B182C]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0B1E3B] px-5 py-3 text-white dark:border-[#1E3354]">
          <span className="flex items-center gap-2 text-sm font-bold">
            <MapPin className="h-4 w-4 text-[#38BDF8]" /> Create Geofence Zone
          </span>
          <button type="button" aria-label="Close geofence modal" onClick={onClose} className="rounded p-1 hover:bg-white/10 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-3">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3 border-b border-slate-200 p-5 text-xs lg:border-r lg:border-b-0 dark:border-[#1E3354]">
            {err && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">{err}</div>}
            <label className="block font-semibold">
              Zone Name <span className="text-red-600">*</span>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Moorebank Intermodal" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block font-semibold">
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="DEPOT">Depot</option>
                  <option value="PORT">Port / Terminal</option>
                  <option value="CUSTOMER">Customer Site</option>
                  <option value="RESTRICTED">Restricted</option>
                  <option value="FUEL_STOP">Fuel Stop</option>
                </select>
              </label>
              <label className="block font-semibold">
                Geofence Group
                <input value={group} onChange={(e) => setGroup(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
            </div>
            <div>
              <span className="block font-semibold">Geofence Access</span>
              <div className="mt-1 flex gap-4">
                {(["PUBLIC", "PRIVATE"] as const).map((a) => (
                  <label key={a} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="gf-access" checked={access === a} onChange={() => setAccess(a)} />
                    {a === "PUBLIC" ? "Public" : "Private"}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block font-semibold">
                Geofence Type
                <select value={type} onChange={(e) => { setType(e.target.value as "POLYGON" | "CIRCLE"); setDraftPoints([]); }} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="POLYGON">Polygon</option>
                  <option value="CIRCLE">Circle</option>
                </select>
              </label>
              <label className="block font-semibold">
                Color
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 h-8 w-full cursor-pointer rounded border border-slate-200" />
              </label>
            </div>
            <label className="block font-semibold">
              Contact No.
              <input value={contactNo} onChange={(e) => setContactNo(e.target.value)} placeholder="+61 2 9000 0000" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px] dark:bg-[#10213A]">
              <span className="font-mono">{draftPoints.length} point(s) placed</span>
              <button type="button" onClick={() => setDraftPoints([])} className="font-semibold text-slate-600 hover:underline cursor-pointer">Clear points</button>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-slate-200 py-2 font-semibold cursor-pointer dark:border-[#1E3354]">Cancel</button>
              <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-[#0B1E3B] py-2 font-bold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer">
                {saving ? "Saving..." : "Save Zone"}
              </button>
            </div>
          </form>

          <div className="relative h-[420px] lg:col-span-2 lg:h-auto lg:min-h-[460px]">
            <GeofenceMap
              geofences={geofences}
              draftPoints={draftPoints}
              onAddPoint={(pt) => setDraftPoints((p) => [...p, pt])}
              className="relative h-full min-h-[460px] w-full overflow-hidden"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
