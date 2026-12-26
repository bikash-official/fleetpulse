"use client";

import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { getOfflineQueueCount } from "@/lib/offline-sync";

export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const [justSynced, setJustSynced] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setOnline(navigator.onLine);
      void getOfflineQueueCount().then(setQueued);
    };
    const handleOnline = () => {
      setOnline(true);
      setJustSynced(true);
      setTimeout(() => setJustSynced(false), 3500);
      void getOfflineQueueCount().then(setQueued);
    };
    const handleOffline = () => {
      setOnline(false);
      void getOfflineQueueCount().then(setQueued);
    };
    const handleSwMsg = (e: MessageEvent) => {
      if (e.data?.type === "SYNC_COMPLETE") {
        setJustSynced(true);
        setQueued(0);
        setTimeout(() => setJustSynced(false), 3500);
      }
    };

    void Promise.resolve().then(refresh);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    navigator.serviceWorker?.addEventListener("message", handleSwMsg);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      navigator.serviceWorker?.removeEventListener("message", handleSwMsg);
    };
  }, []);

  if (online && !justSynced) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-x-0 top-0 z-[110] flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white shadow-md ${
        online ? "bg-emerald-700" : "bg-[#b91c1c]"
      }`}
      style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top, 0px))" }}
    >
      {online ? (
        <>
          <Wifi className="h-3.5 w-3.5" /> Back online — queued changes synced.
        </>
      ) : (
        <>
          <WifiOff className="h-3.5 w-3.5" /> You are offline. Changes will sync when connected
          {queued > 0 ? ` (${queued} queued).` : "."}
        </>
      )}
    </div>
  );
}
