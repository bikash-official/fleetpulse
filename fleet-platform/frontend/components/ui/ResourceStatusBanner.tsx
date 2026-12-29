"use client";

import Link from "next/link";
import { ErrorState } from "@/components/ErrorState";
import { CardSkeleton } from "@/components/Skeleton";
import { useIsOffline } from "@/lib/connectivity";
import type { ApiResourceResult } from "@/lib/use-api-resource";

interface ResourceStatusBannerProps {
  resources: Array<
    Pick<
      ApiResourceResult<unknown>,
      "isLoading" | "isInitialLoad" | "isGracePeriod" | "isAuthError" | "errorMessage" | "retry"
    >
  >;
  title?: string;
}

/**
 * Compact shared skeleton / 401-auth / error+retry banner for pages consuming one or more
 * `useApiResource()` hooks. Suppresses per-component network errors while the global
 * `OfflineBanner` is active or during the initial 500ms load grace window.
 */
export function ResourceStatusBanner({
  resources,
  title = "Unable to load live data",
}: ResourceStatusBannerProps) {
  const isOffline = useIsOffline();
  const hasAuthError = resources.some((r) => r.isAuthError);
  const firstErr = resources.find((r) => r.errorMessage && !r.isAuthError);
  const isInitialLoading = resources.some((r) => r.isInitialLoad ?? r.isLoading);
  const inGrace = resources.some((r) => r.isGracePeriod);

  if (hasAuthError) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100"
      >
        <div>
          <p className="font-bold">Sign in required</p>
          <p className="mt-0.5 text-amber-900 dark:text-amber-200">
            Your session is missing or expired. Sign in to load tenant data.
          </p>
        </div>
        <Link
          href="/login"
          className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white hover:bg-[#16335F]"
        >
          Sign In
        </Link>
      </div>
    );
  }

  // Global slim amber OfflineBanner handles offline communication — avoid per-component spam
  if (isOffline) {
    return null;
  }

  if (isInitialLoading || (firstErr && inGrace)) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="initial-skeleton">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  if (firstErr) {
    return (
      <ErrorState
        title={title}
        message={firstErr.errorMessage ?? "Could not reach the FleetPulse API."}
        onRetry={() => {
          void Promise.all(resources.map((r) => r.retry()));
        }}
      />
    );
  }

  return null;
}
