"use client";

import { useEffect } from "react";
import { initFirebaseAnalytics } from "@/lib/firebase";

/**
 * Mounts Firebase Analytics lazily after first paint so gtag.js does not block hydration/TBT.
 */
export function FirebaseInit() {
  useEffect(() => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(() => void initFirebaseAnalytics(), { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => void initFirebaseAnalytics(), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}
