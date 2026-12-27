"use client";

import useSWR from "swr";
import { useState } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GeofenceMap } from "@/components/GeofenceMap";
import { GeofenceModal } from "@/components/GeofenceModal";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import type { GeofenceRecord } from "@/lib/fleet-api";

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.ok ? res.json() : [];
};

export default function GeofencesSettingsPage() {
  const { data: geofences = [], mutate } = useSWR<GeofenceRecord[]>("/api/settings/geofences", fetcher);
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#1D4ED8");
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const saveFence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || draftPoints.length < 3) {
      setNotice("Enter a zone name and click at least 3 points on the map to draw a polygon.");
      return;
    }
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const closed = [...draftPoints, draftPoints[0]];
    const res = await fetch(`${API_BASE_URL}/api/settings/geofences`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: name.trim(), type: "POLYGON", color, coordinates: closed }),
    });
    if (res.ok) {
      setNotice(`Saved polygon geofence "${name.trim()}". Entry/exit events will appear in Geofence reports.`);
      setName("");
      setDraftPoints([]);
      await mutate();
    } else {
      setNotice("Unable to save geofence. Ensure the FleetPulse API is running.");
    }
  };

  const removeFence = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/settings/geofences/${id}`, { method: "DELETE", headers: getAuthHeaders() });
    await mutate();
  };

  return (
    <AppShell title="Advanced Geofencing (Polygon Editor)" subtitle="Click on the Sydney map to place polygon vertices, save depot/port hubs, and trigger entry/exit alerts">
      {notice && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">{notice}</div>}

      <div className="flex justify-end">
        <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Open Full Geofence Modal
        </button>
      </div>

      <GeofenceModal open={modalOpen} geofences={geofences} onClose={() => setModalOpen(false)} onSaved={() => void mutate()} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="fp-card overflow-hidden lg:col-span-2 h-[460px]">
          <GeofenceMap
            geofences={geofences}
            draftPoints={draftPoints}
            onAddPoint={(pt) => setDraftPoints((p) => [...p, pt])}
          />
        </section>

        <section className="fp-card space-y-4 p-5 text-xs">
          <form onSubmit={saveFence} className="space-y-2.5">
            <h2 className="text-sm font-bold flex items-center gap-1.5"><MapPin className="h-4 w-4 text-[#1D4ED8]" /> Draw New Polygon</h2>
            <input required aria-label="Geofence name" placeholder="Zone name (e.g. Moorebank Hub)" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-1.5" />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2">Color <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-6 w-8 cursor-pointer" /></label>
              <span className="font-mono text-slate-500">{draftPoints.length} vertices</span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDraftPoints([])} className="flex-1 rounded-lg border py-1.5 font-semibold cursor-pointer">Clear</button>
              <button type="submit" className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] py-1.5 font-bold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Save Zone
              </button>
            </div>
          </form>

          <div className="space-y-1.5 border-t border-slate-100 pt-3 max-h-64 overflow-y-auto" tabIndex={0} aria-label="Saved geofences list">
            <div className="font-bold text-slate-700">Active Zones ({geofences.length})</div>
            {geofences.map((g) => (
              <div key={g.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2">
                <span className="flex items-center gap-2 truncate font-medium">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: g.color || "#1D4ED8" }} />
                  <span className="truncate">{g.name}</span>
                </span>
                <button type="button" aria-label={`Delete ${g.name}`} onClick={() => void removeFence(g.id)} className="text-rose-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
