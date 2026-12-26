"use client";

import { useEffect } from "react";
import { observe } from "@nestjs/observe-browser";

const OBSERVE_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_OBSERVE_KEY ?? "pk_U0NzUgG1VHXf3Pt3nb7gm5I9yTuxJH46";

const ALLOWED_ORIGINS = ["http://localhost:3000"];

export function ObserveInit() {
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const isAllowedOrigin = ALLOWED_ORIGINS.includes(window.location.origin);

    observe.init({
      publicKey: OBSERVE_PUBLIC_KEY,
      enabled: isAllowedOrigin,
      allowUrls: ALLOWED_ORIGINS,
      environment: process.env.NODE_ENV,
    });

    if (isAllowedOrigin) {
      console.log("✅ FleetPulse Observe initialized successfully.");
    }
  }, []);

  return null;
}
