"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Wifi } from "lucide-react";
import { useIsOffline } from "@/lib/connectivity";
import { getOfflineQueueCount } from "@/lib/offline-sync";

export { reportBackendConnectivity, useIsOffline } from "@/lib/connectivity";

export function OfflineBanner() {
  const isOffline = useIsOffline();
  const [queued, setQueued] = useState(0);
  const [wasOffline, setWasOffline] = useState(false);
  const [justRestored, setJustRestored] = useState(false);

  useEffect(() => {
    if (isOffline) {
      void getOfflineQueueCount().then(setQueued);
      void Promise.resolve().then(() => {
        setWasOffline(true);
        setJustRestored(false);
      });
      return;
    }

    if (wasOffline) {
      void Promise.resolve().then(() => {
        setJustRestored(true);
        setWasOffline(false);
        void getOfflineQueueCount().then(setQueued);
      });
    }
  }, [isOffline, wasOffline]);

  useEffect(() => {
    if (!justRestored) return;
    const timer = window.setTimeout(() => setJustRestored(false), 3000);
    return () => window.clearTimeout(timer);
  }, [justRestored]);

  useEffect(() => {
    const handleSwMsg = (e: MessageEvent) => {
      if (e.data?.type === "SYNC_COMPLETE") {
        setQueued(0);
        setJustRestored(true);
        window.setTimeout(() => setJustRestored(false), 3000);
      }
    };
    navigator.serviceWorker?.addEventListener("message", handleSwMsg);
    return () => {
      navigator.serviceWorker?.removeEventListener("message", handleSwMsg);
    };
  }, []);

  if (!isOffline && !justRestored) {
    return (
      <div
        className="h-7 w-full shrink-0 bg-white dark:bg-[#0B182C]"
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-banner"
      className={`flex h-7 w-full shrink-0 items-center justify-center gap-2 px-4 text-xs font-semibold transition-colors ${
        isOffline
          ? "bg-amber-400 text-amber-950"
          : "bg-emerald-600 text-white"
      }`}
    >
      {isOffline ? (
        <>
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            You&apos;re offline. Some data may be stale.
            {queued > 0 ? ` (${queued} queued)` : ""}
          </span>
        </>
      ) : (
        <>
          <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Back online — live telemetry restored.</span>
        </>
      )}
    </div>
  );
}
