"use client";

import { useSyncExternalStore } from "react";

let backendUnreachable = false;
const listeners = new Set<() => void>();

export function reportBackendConnectivity(reachable: boolean): void {
  if (typeof window === "undefined") return;
  const next = !reachable;
  if (backendUnreachable === next) return;
  backendUnreachable = next;
  listeners.forEach((cb) => cb());
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  listeners.add(callback);
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return !navigator.onLine || backendUnreachable;
}

/** Shared hook returning true when the browser is offline or the FleetPulse API is unreachable. */
export function useIsOffline(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
