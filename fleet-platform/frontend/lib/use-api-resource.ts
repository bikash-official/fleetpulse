"use client";

import { useEffect, useState } from "react";
import useSWR, { type KeyedMutator, type SWRConfiguration } from "swr";
import { ApiHttpError, DEFAULT_TENANT_ID, fetchWithAuthRetry } from "./api";

export interface UseApiResourceOptions<T> extends SWRConfiguration<T, ApiHttpError> {
  tenantId?: string;
  /** Return true when the loaded value represents an empty dataset. */
  emptyWhen?: (data: T | undefined) => boolean;
}

export interface ApiResourceResult<T> {
  data: T | undefined;
  error: ApiHttpError | undefined;
  status: number | null;
  isAuthError: boolean;
  /** True only while the very first request has not settled yet (not on background refetches). */
  isInitialLoad: boolean;
  /** True during the initial 500ms grace window so transient network errors do not flash. */
  isGracePeriod: boolean;
  isLoading: boolean;
  isValidating: boolean;
  isEmpty: boolean;
  errorMessage: string | null;
  retry: () => Promise<T | undefined>;
  mutate: KeyedMutator<T>;
}

async function fetchJsonWithAuthRetry<T>(path: string, tenantId: string): Promise<T> {
  const res = await fetchWithAuthRetry(path, tenantId);
  if (!res.ok) {
    let detail = `Request failed (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body?.message) && body.message.length > 0) {
        detail = body.message.join("; ");
      } else if (typeof body?.message === "string" && body.message.trim()) {
        detail = body.message;
      }
    } catch {
      // Non-JSON error body; keep status-based message
    }
    throw new ApiHttpError(detail, res.status);
  }
  return (await res.json()) as T;
}

function defaultIsEmpty(data: unknown): boolean {
  if (data === undefined || data === null) return false;
  if (Array.isArray(data)) return data.length === 0;
  return false;
}

/**
 * Shared client data-loading hook wrapping SWR + `fetchWithAuthRetry`.
 * Guarantees: `res.ok` checking, single-flight `401 -> /api/auth/refresh -> retry`,
 * typed HTTP errors, `isInitialLoad` (first fetch only), 500ms grace window, and empty detection.
 */
export function useApiResource<T>(
  path: string | null | undefined,
  options: UseApiResourceOptions<T> = {},
): ApiResourceResult<T> {
  const { tenantId = DEFAULT_TENANT_ID, emptyWhen, ...swrOpts } = options;
  const key = path ? ([path, tenantId] as const) : null;
  const [graceElapsed, setGraceElapsed] = useState(false);

  useEffect(() => {
    if (!path) return;
    const timer = window.setTimeout(() => setGraceElapsed(true), 500);
    return () => window.clearTimeout(timer);
  }, [path]);

  const { data, error, isLoading, isValidating, mutate } = useSWR<T, ApiHttpError>(
    key,
    ([p, tid]: readonly [string, string]) => fetchJsonWithAuthRetry<T>(p, tid),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
      ...swrOpts,
    },
  );

  const status = error instanceof ApiHttpError ? error.status : null;
  const isAuthError = status === 401;
  const hasPath = Boolean(path);
  const isInitialLoad = hasPath && data === undefined && !error && (isLoading || !graceElapsed);
  const isGracePeriod = hasPath && !graceElapsed;
  const errorMessage = error
    ? isAuthError
      ? "Session expired or missing. Sign in to load live data."
      : error.message
    : null;
  const isEmpty =
    !isLoading &&
    !error &&
    data !== undefined &&
    (emptyWhen ? emptyWhen(data) : defaultIsEmpty(data));

  return {
    data,
    error,
    status,
    isAuthError,
    isInitialLoad,
    isGracePeriod,
    isLoading: hasPath && isLoading,
    isValidating,
    isEmpty,
    errorMessage,
    retry: () => mutate(),
    mutate,
  };
}
