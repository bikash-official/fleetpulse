"use client";

import { useState } from "react";
import { Bell, BellRing, CheckCircle2 } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buf = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buf);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationManager() {
  const [status, setStatus] = useState<"idle" | "subscribed" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  const enablePush = async () => {
    setMessage(null);
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
      setStatus("error");
      setMessage("Web Push is not supported in this browser.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("error");
        setMessage("Notification permission was denied.");
        return;
      }

      const keyRes = await fetch(`${API_BASE_URL}/api/notifications/vapid-public-key`, { headers: getAuthHeaders() });
      const keyData = await keyRes.json();
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || keyData.publicKey;
      if (!vapidKey) {
        setStatus("error");
        setMessage("VAPID public key not configured.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });

      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/notifications/subscribe`, {
        method: "POST",
        headers,
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      setStatus("subscribed");
      setMessage("Push notifications enabled for HIGH priority SOS, Immobilizer & Geofence alerts.");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Subscription failed.");
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-[#1E3354] dark:bg-[#0F1E35]">
      <div className="flex items-center gap-2.5">
        {status === "subscribed" ? (
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
        ) : (
          <BellRing className="h-5 w-5 text-[#1D4ED8]" />
        )}
        <div>
          <div className="font-bold text-slate-900 dark:text-white">Browser Push Alerts (VAPID)</div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            {message ?? "Receive instant SOS, Immobilizer, and Geofence breach alerts even when the tab is closed."}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void enablePush()}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#16335F] cursor-pointer"
      >
        <Bell className="h-3.5 w-3.5" /> {status === "subscribed" ? "Push Enabled" : "Enable Push"}
      </button>
    </div>
  );
}
