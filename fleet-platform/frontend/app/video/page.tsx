"use client";

import Hls from "hls.js";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Film, Video, Zap } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface VideoEventRow {
  id: string;
  type: string;
  startAt: string;
  aiConfidence: number;
  videoUrl: string | null;
  reviewedAt: string | null;
  dashcam: { serial: string; type: string; streamUrl?: string | null; vehicle: { registrationNumber: string } };
}

export default function VideoPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const eventsRes = useApiResource<VideoEventRow[] | { events?: VideoEventRow[] }>("/api/video/events");
  const devicesRes = useApiResource<Array<{ id: string; serial: string; type: string; vehicle: { registrationNumber: string } }>>("/api/video/devices");
  const events = Array.isArray(eventsRes.data) ? eventsRes.data : (eventsRes.data?.events ?? []);
  const devices = Array.isArray(devicesRes.data) ? devicesRes.data : [];
  const { mutate } = eventsRes;
  const [selected, setSelected] = useState<VideoEventRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    const src = selected?.videoUrl;
    if (!el || !src) return;
    if (src.endsWith(".m3u8") && Hls.isSupported()) {
      const hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(el);
      return () => hls.destroy();
    }
    el.src = src;
  }, [selected]);

  const simulateWebhook = async () => {
    const res = await fetchWithAuthRetry("/api/video/webhook", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType: "HARSH_BRAKE", confidence: 0.93 }),
    });
    if (res.ok) {
      setNotice("AI dashcam webhook event recorded and HIGH priority alert created.");
      await mutate();
    } else {
      setNotice("Could not reach FleetPulse video webhook API.");
    }
  };

  const review = async (id: string) => {
    await fetchWithAuthRetry(`/api/video/events/${id}/review`, DEFAULT_TENANT_ID, { method: "POST" });
    await mutate();
  };

  return (
    <AppShell
      title="Video Telematics & AI Dashcams"
      subtitle="HLS.js clip player, vendor-agnostic AI dashcam webhook intake, and incident review workflow"
      actions={
        <button
          type="button"
          onClick={() => void simulateWebhook()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
        >
          <Zap className="h-3.5 w-3.5 text-sky-400" /> Simulate AI Event
        </button>
      }
    >
      <ResourceStatusBanner resources={[eventsRes, devicesRes]} />
      {notice && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-medium text-blue-900">{notice}</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="fp-card lg:col-span-2 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-1.5"><Film className="h-4 w-4 text-[#1D4ED8]" /> HLS.js Clip Player</h2>
            <span className="text-[11px] text-slate-600">{devices.length} connected cameras</span>
          </div>
          <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl bg-[#0B1E3B] text-white text-center">
            {selected?.videoUrl ? (
              <video ref={videoRef} controls className="h-full w-full object-contain" aria-label={`Dashcam clip ${selected.type}`} />
            ) : selected ? (
              <div className="space-y-2 p-6">
                <Video className="mx-auto h-10 w-10 text-sky-400" />
                <div className="font-bold">{selected.type} — {selected.dashcam.vehicle.registrationNumber}</div>
                <div className="text-xs text-sky-200">Camera {selected.dashcam.serial} · AI Confidence {Math.round(selected.aiConfidence * 100)}%</div>
                <div className="text-[11px] text-slate-300">HLS.js player mounted — upload an MP4 or attach live .m3u8 camera feed to stream.</div>
              </div>
            ) : (
              <div className="text-xs text-slate-300 p-6">Select an AI dashcam event below to load clip playback and timeline metadata.</div>
            )}
          </div>
        </section>

        <section tabIndex={0} aria-label="Active dashcam devices" className="fp-card p-4 space-y-2 max-h-96 overflow-y-auto">
          <div className="text-xs font-bold">Active Cameras ({devices.length})</div>
          {devices.map((d) => (
            <div key={d.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
              <div className="font-mono font-bold">{d.serial}</div>
              <div className="text-slate-600">{d.vehicle.registrationNumber} · {d.type}</div>
            </div>
          ))}
        </section>
      </div>

      <section className="fp-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold">AI Dashcam Events ({events.length})</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Serial</th>
                <th className="px-4 py-2.5">Event Type</th>
                <th className="px-4 py-2.5 text-right">Confidence</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setSelected(e)}>
                  <td className="px-4 py-2 font-mono text-slate-600">{e.startAt.slice(0, 16).replace("T", " ")}</td>
                  <td className="px-4 py-2 font-mono font-semibold">{e.dashcam.vehicle.registrationNumber}</td>
                  <td className="px-4 py-2 font-mono">{e.dashcam.serial}</td>
                  <td className="px-4 py-2"><span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-[#b91c1c]">{e.type}</span></td>
                  <td className="px-4 py-2 text-right tabular-nums">{Math.round(e.aiConfidence * 100)}%</td>
                  <td className="px-4 py-2 text-right">
                    {e.reviewedAt ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="h-3.5 w-3.5" /> Reviewed</span>
                    ) : (
                      <button type="button" onClick={(ev) => { ev.stopPropagation(); void review(e.id); }} className="rounded bg-[#0B1E3B] px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer">
                        Review
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
