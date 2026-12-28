import { API_BASE_URL, getAuthHeaders } from "./api";

export async function adminFetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = getAuthHeaders();
  if (init?.headers) {
    new Headers(init.headers).forEach((v, k) => headers.set(k, v));
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new Error(
      "Cannot reach FleetPulse backend API. Confirm the server is running and check your network connection, then click Retry.",
    );
  }

  if (!res.ok) {
    let serverMessage = "";
    let isOffline = false;
    try {
      const body = (await res.json()) as { message?: string | string[]; error?: string; offline?: boolean };
      isOffline = Boolean(body.offline);
      if (Array.isArray(body.message)) serverMessage = body.message.join("; ");
      else if (typeof body.message === "string") serverMessage = body.message;
      else if (typeof body.error === "string") serverMessage = body.error;
    } catch {
      // Non-JSON upstream error
    }

    if (res.status === 503 || isOffline) {
      throw new Error(
        serverMessage
          ? `Service unavailable (HTTP 503): ${serverMessage}`
          : "Backend API is unreachable (HTTP 503). Confirm the FleetPulse server and database are running, then click Retry.",
      );
    }
    if (res.status === 401) {
      throw new Error("Authentication required (HTTP 401). Please sign in again to access Back Office.");
    }
    if (res.status === 403) {
      throw new Error("Access denied (HTTP 403). Super-Admin, Owner, or Admin role is required.");
    }
    throw new Error(serverMessage ? `${serverMessage} (HTTP ${res.status})` : `Request failed (HTTP ${res.status}).`);
  }

  return (await res.json()) as T;
}
