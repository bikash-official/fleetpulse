"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, QrCode, Share2, X } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface ShareVehicleModalProps {
  open: boolean;
  vehicleId: string;
  plate: string;
  latitude: number | null;
  longitude: number | null;
  onClose: () => void;
}

export function ShareVehicleModal({
  open,
  vehicleId,
  plate,
  latitude,
  longitude,
  onClose,
}: ShareVehicleModalProps) {
  const [expiresHours, setExpiresHours] = useState(24);
  const [include, setInclude] = useState({
    location: true,
    driver: false,
    eta: false,
    tripHistory: false,
    mobile: false,
    regions: true,
  });
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ shareUrl: string; qrDataUrl: string; expiresAt: string } | null>(null);

  if (!open) return null;

  const generate = async () => {
    setCreating(true);
    setErr(null);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/tracking/vehicles/${vehicleId}/share-link`, {
        method: "POST",
        headers,
        body: JSON.stringify({ expiresHours, include }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { token?: string; shareUrl: string; qrDataUrl: string; expiresAt: string };
      // Always guarantee public viewer URL format /share/<token>
      const normalizedUrl = data.token
        ? `${window.location.origin}/share/${encodeURIComponent(data.token)}`
        : data.shareUrl.replace(/\/tracking\?share=([^&]+)/, "/share/$1");
      setResult({ ...data, shareUrl: normalizedUrl });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to generate share link.");
    } finally {
      setCreating(false);
    }
  };

  const copyLink = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const mapsUrl =
    latitude !== null && longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Share live tracking for ${plate}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl dark:border-[#1E3354] dark:bg-[#0B182C]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0B1E3B] px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-sm font-bold">
            <Share2 className="h-4 w-4 text-[#38BDF8]" /> Share Live Tracking · {plate}
          </span>
          <button type="button" aria-label="Close share modal" onClick={onClose} className="rounded p-1 hover:bg-white/15 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {err && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">{err}</div>}

          <div>
            <span className="mb-1.5 block font-semibold">Included Fields (Signed Public Link)</span>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ["location", "Current Location"],
                ["driver", "Driver Details"],
                ["eta", "ETA"],
                ["tripHistory", "Trip History"],
                ["mobile", "Mobile Number"],
                ["regions", "Company / Branch"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 cursor-pointer dark:border-[#1E3354]">
                  <input
                    type="checkbox"
                    checked={include[key]}
                    onChange={(e) => setInclude((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <label className="block font-semibold">
            Link Expiration
            <select
              value={expiresHours}
              onChange={(e) => setExpiresHours(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]"
            >
              <option value={1}>1 Hour</option>
              <option value={4}>4 Hours</option>
              <option value={24}>24 Hours</option>
              <option value={168}>7 Days</option>
            </select>
          </label>

          <button
            type="button"
            disabled={creating}
            onClick={() => void generate()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] py-2 font-bold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer"
          >
            <QrCode className="h-4 w-4" />
            {creating ? "Signing Link..." : "Generate Signed Link & QR"}
          </button>

          {result && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={result.qrDataUrl} alt={`QR code for ${plate}`} width={144} height={144} className="h-36 w-36 rounded-lg border bg-white p-1" />
              </div>
              <div className="break-all rounded border bg-white px-2 py-1 font-mono text-[10px] text-slate-700 dark:border-[#1E3354] dark:bg-[#0B182C] dark:text-slate-200">
                {result.shareUrl}
              </div>
              <div className="text-[10px] text-slate-600 dark:text-slate-300">
                Expires {result.expiresAt.slice(0, 19).replace("T", " ")} UTC · Audited in workspace log
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#1D4ED8] py-1.5 font-semibold text-white cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy Link"}
                </button>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1.5 font-semibold text-slate-800 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open Maps
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
