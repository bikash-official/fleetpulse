"use client";

import { useEffect } from "react";
import { initFirebaseAnalytics } from "@/lib/firebase";

/**
 * Mounts Firebase Analytics on the client once public Firebase env vars are configured.
 */
export function FirebaseInit() {
  useEffect(() => {
    void initFirebaseAnalytics();
  }, []);

  return null;
}
