/**
 * Frontend mirror of the canonical 5-rung FleetPulse role ladder (`backend/src/auth/roles.ts`).
 * Single source of truth for sidebar filtering, URL route guards, and "View As Customer" preview.
 */
export type CanonicalRole = "SUPER_ADMIN" | "RESELLER" | "OWNER" | "MANAGER" | "DRIVER";

const LEGACY_ROLE_MAP: Record<string, CanonicalRole> = {
  SUPER_ADMIN: "SUPER_ADMIN",
  BACK_OFFICE_ADMIN: "SUPER_ADMIN",
  PLATFORM_ADMIN: "SUPER_ADMIN",
  PLATFORM_OWNER: "SUPER_ADMIN",
  RESELLER: "RESELLER",
  PARTNER: "RESELLER",
  SUPPORT_AGENT: "RESELLER",
  OWNER: "OWNER",
  ADMIN: "OWNER",
  CUSTOMER_ADMIN: "OWNER",
  BRANCH_MANAGER: "OWNER",
  MANAGER: "MANAGER",
  DISPATCHER: "MANAGER",
  OPERATOR: "MANAGER",
  CUSTOMER: "MANAGER",
  VIEWER: "MANAGER",
  READ_ONLY: "MANAGER",
  INSTALLER: "MANAGER",
  DRIVER: "DRIVER",
};

export function normalizeRole(raw?: string | null): CanonicalRole {
  const key = (raw ?? "").trim().toUpperCase();
  return LEGACY_ROLE_MAP[key] ?? "MANAGER";
}

export function isPlatformOwnerRole(raw?: string | null): boolean {
  return normalizeRole(raw) === "SUPER_ADMIN";
}

export function isResellerOrAboveRole(raw?: string | null): boolean {
  const c = normalizeRole(raw);
  return c === "SUPER_ADMIN" || c === "RESELLER";
}

export const VIEW_AS_STORAGE_KEY = "fleetpulse_view_as_customer";

export function subscribeViewAs(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("fleetpulse:viewas", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("fleetpulse:viewas", callback);
  };
}

export function getViewAsSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(VIEW_AS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function getViewAsServerSnapshot(): boolean {
  return false;
}

export function clearSwApiCache(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    navigator.serviceWorker.controller?.postMessage({ type: "CLEAR_API_CACHE" });
  } catch {
    // Ignore SW errors
  }
}

export function setViewAsCustomer(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) window.localStorage.setItem(VIEW_AS_STORAGE_KEY, "1");
    else window.localStorage.removeItem(VIEW_AS_STORAGE_KEY);
    clearSwApiCache();
    window.dispatchEvent(new Event("fleetpulse:viewas"));
  } catch {
    // Ignore storage errors
  }
}

export function getEffectiveRole(rawRole?: string | null, viewAsCustomer = false): CanonicalRole {
  const actual = normalizeRole(rawRole);
  if (actual === "SUPER_ADMIN" && viewAsCustomer) return "OWNER";
  return actual;
}

const SUPER_ADMIN_ONLY_PREFIXES = ["/simulator"];
const REGISTRY_AND_ADMIN_PREFIXES = [
  "/admin",
  "/gateway",
  "/devices/mapping",
  "/device-compatibility",
  "/troubleshooting",
  "/settings/device-integration",
];
const OWNER_AND_ABOVE_PREFIXES = [
  "/pair-device",
  "/onboarding",
  "/commands",
  "/developer",
  "/settings/developer",
  "/settings/billing",
  "/settings/bulk",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Default-deny route authorization check mirroring backend @Roles guards.
 * Returns true if the effective role may render `pathname`.
 */
export function canAccessRoute(
  rawRole: string | null | undefined,
  pathname: string,
  viewAsCustomer = false,
): boolean {
  // Public routes always render
  if (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/terms" ||
    pathname === "/offline" ||
    pathname.startsWith("/share/")
  ) {
    return true;
  }

  // Fail-closed on restricted admin/registry/simulator prefixes while role is hydrating or absent.
  if (!rawRole) {
    if (
      SUPER_ADMIN_ONLY_PREFIXES.some((p) => matchesPrefix(pathname, p)) ||
      REGISTRY_AND_ADMIN_PREFIXES.some((p) => matchesPrefix(pathname, p))
    ) {
      return false;
    }
    return true;
  }

  const effective = getEffectiveRole(rawRole, viewAsCustomer);
  if (SUPER_ADMIN_ONLY_PREFIXES.some((p) => matchesPrefix(pathname, p))) {
    return effective === "SUPER_ADMIN";
  }
  if (REGISTRY_AND_ADMIN_PREFIXES.some((p) => matchesPrefix(pathname, p))) {
    return effective === "SUPER_ADMIN" || effective === "RESELLER";
  }
  if (OWNER_AND_ABOVE_PREFIXES.some((p) => matchesPrefix(pathname, p))) {
    return effective === "SUPER_ADMIN" || effective === "RESELLER" || effective === "OWNER";
  }
  return true;
}
