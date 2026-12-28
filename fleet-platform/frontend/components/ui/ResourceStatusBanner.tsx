"use client";

import Link from "next/link";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import type { ApiResourceResult } from "@/lib/use-api-resource";

interface ResourceStatusBannerProps {
  resources: Array<Pick<ApiResourceResult<unknown>, "isLoading" | "isAuthError" | "errorMessage" | "retry">>;
  title?: string;
}

/**
 * Compact shared loading / 401-auth / error+retry banner for pages consuming one or more
 * `useApiResource()` hooks without duplicating boilerplate per page.
 */
export function ResourceStatusBanner({
  resources,
  title = "Unable to load live data",
}: ResourceStatusBannerProps) {
  const hasAuthError = resources.some((r) => r.isAuthError);
  const firstErr = resources.find((r) => r.errorMessage && !r.isAuthError);
  const isInitialLoading = resources.some((r) => r.isLoading);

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

  if (isInitialLoading) {
    return <LoadingSkeleton rows={3} columns={4} />;
  }

  return null;
}
