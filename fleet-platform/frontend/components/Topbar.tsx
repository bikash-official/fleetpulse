"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Crown,
  Eye,
  Globe,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  Scale,
  Search,
  ShieldAlert,
  Sun,
  UserPlus,
  Webhook,
  X,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import {
  BACKOFFICE_NAVIGATION_MODULES,
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  NAVIGATION_MODULES,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import {
  clearSwApiCache,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  isPlatformOwnerRole,
  isResellerOrAboveRole,
  setViewAsCustomer,
  subscribeViewAs,
} from "@/lib/roles";
import { MobileDrawer } from "./MobileDrawer";
import { useTheme } from "./ThemeProvider";
import { VoiceSearchButton } from "./VoiceSearchButton";

interface AlertCounts {
  high: number;
  medium: number;
  low: number;
  unacknowledgedTotal: number;
}

interface TopbarProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

function getBreadcrumbTrail(pathname: string): string[] {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    for (const m of BACKOFFICE_NAVIGATION_MODULES) {
      if (m.href === pathname) return ["Super Admin", m.label === "Dashboard" ? "Overview" : m.label];
      const child = m.children?.find((c) => c.href === pathname);
      if (child) return ["Super Admin", m.label, child.label];
    }
    return ["Super Admin"];
  }
  for (const m of NAVIGATION_MODULES) {
    if (m.href === pathname) return [m.label];
    const child = m.children?.find((c) => c.href === pathname);
    if (child) return [m.label, child.label];
  }
  return [];
}

export function Topbar({ title, subtitle, actions }: TopbarProps) {
  const t = useTranslations("topbar");
  const router = useRouter();
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const role = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const viewAsCustomer = useSyncExternalStore(
    subscribeViewAs,
    getViewAsSnapshot,
    getViewAsServerSnapshot,
  );
  const isOwnerPlatform = isPlatformOwnerRole(role);
  const showSuperAdminLink = isResellerOrAboveRole(role) && !viewAsCustomer;
  const breadcrumbTrail = getBreadcrumbTrail(pathname);
  const [search, setSearch] = useState("");
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [counts, setCounts] = useState<AlertCounts>({
    high: 0,
    medium: 0,
    low: 0,
    unacknowledgedTotal: 0,
  });
  const [userName, setUserName] = useState("Sarah Jenkins");
  const [userEmail, setUserEmail] = useState("admin@fleetpulse.com.au");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwdFeedback, setPwdFeedback] = useState<string | null>(null);
  const [appTier, setAppTier] = useState<"STANDARD" | "PREMIUM">("PREMIUM");
  const [locale, setLocale] = useState<"en" | "ne" | "hi">("en");
  const [systemStatus, setSystemStatus] = useState<"HEALTHY" | "DEGRADED" | "DOWN">("HEALTHY");
  const [statusOpen, setStatusOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const isStaff = isResellerOrAboveRole(role) && !viewAsCustomer;
    const statusPath = isStaff ? "/api/admin/health" : "/api/health";

    const checkSystemHealth = () => {
      fetch(`${API_BASE_URL}${statusPath}`, {
        headers: isStaff ? getAuthHeaders() : undefined,
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { overallStatus?: string; status?: string } | null) => {
          if (!active || !d) {
            if (active) setSystemStatus("DEGRADED");
            return;
          }
          const raw = (d.overallStatus ?? d.status ?? "").toUpperCase();
          if (raw === "HEALTHY" || raw === "OK") setSystemStatus("HEALTHY");
          else if (raw === "DOWN") setSystemStatus("DOWN");
          else setSystemStatus("DEGRADED");
        })
        .catch(() => {
          if (active) setSystemStatus("DEGRADED");
        });
    };

    checkSystemHealth();
    const timer = window.setInterval(checkSystemHealth, 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [role, viewAsCustomer]);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/alerts/counts`, {
      headers: getAuthHeaders(),
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AlertCounts | null) => {
        if (active && data) setCounts(data);
      })
      .catch(() => undefined);

    try {
      const savedLocale = window.localStorage.getItem("fleetpulse_locale");
      if (savedLocale === "en" || savedLocale === "ne" || savedLocale === "hi") {
        void Promise.resolve().then(() => setLocale(savedLocale));
      }
      const savedTier = window.localStorage.getItem("fleetpulse_app_tier");
      if (savedTier === "STANDARD" || savedTier === "PREMIUM") {
        void Promise.resolve().then(() => setAppTier(savedTier));
      }
    } catch { /* ignore */ }

    try {
      const stored = window.localStorage.getItem("fleetpulse_user");
      if (stored) {
        const parsed = JSON.parse(stored) as { name?: string; email?: string };
        void Promise.resolve().then(() => {
          if (!active) return;
          if (parsed.name) setUserName(parsed.name);
          if (parsed.email) setUserEmail(parsed.email);
        });
      }
    } catch {
      // Ignore storage errors
    }

    return () => {
      active = false;
    };
  }, []);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    if (!q) return;
    router.push(`/tracking?search=${encodeURIComponent(q)}`);
  };

  const handleLogout = () => {
    try {
      clearSwApiCache();
      window.localStorage.removeItem("fleetpulse_access_token");
      window.localStorage.removeItem("fleetpulse_refresh_token");
      window.localStorage.removeItem("fleetpulse_user");
      window.localStorage.removeItem("fleetpulse_view_as_customer");
    } catch {
      // Ignore
    }
    router.push("/login");
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/auth/change-password`, {
        method: "POST",
        headers,
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Failed to change password." }));
        setPwdFeedback(body.message ?? "Sign in required to change password.");
        return;
      }
      setPwdFeedback("Password updated securely.");
      setCurrentPassword("");
      setNewPassword("");
    } catch {
      setPwdFeedback("Unable to reach FleetPulse auth service.");
    }
  };

  const initials = userName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <header
        className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md lg:px-6 dark:border-[#1E3354] dark:bg-[#0B182C]/95"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))" }}
      >
        <div className="flex min-w-0 shrink items-center gap-2.5">
          <MobileDrawer />
          <div className="min-w-0">
            {breadcrumbTrail.length > 1 && (
              <nav aria-label="Active location breadcrumb" className="mb-0.5 flex items-center gap-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                {breadcrumbTrail.map((seg, i) => (
                  <span key={`${seg}-${i}`} className="inline-flex items-center gap-1">
                    {i > 0 && <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />}
                    <span className={i === breadcrumbTrail.length - 1 ? "text-[#1D4ED8] dark:text-sky-300" : ""}>{seg}</span>
                  </span>
                ))}
              </nav>
            )}
            <p className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </p>
            {subtitle && (
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {actions}

          {/* System Status Trust Signal */}
          <div className="relative hidden lg:block">
            <button
              type="button"
              onClick={() => {
                if (showSuperAdminLink) {
                  router.push("/admin");
                  return;
                }
                setStatusOpen((o) => !o);
                setBellOpen(false);
                setMenuOpen(false);
              }}
              aria-label={
                systemStatus === "HEALTHY"
                  ? "System status: All Systems Operational"
                  : systemStatus === "DOWN"
                    ? "System status: Service Disruption"
                    : "System status: Degraded Performance"
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                systemStatus === "HEALTHY"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : systemStatus === "DOWN"
                    ? "border-red-200 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200"
                    : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  systemStatus === "HEALTHY"
                    ? "bg-emerald-500 animate-pulse"
                    : systemStatus === "DOWN"
                      ? "bg-red-500"
                      : "bg-amber-500"
                }`}
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">
                {systemStatus === "HEALTHY"
                  ? "All Systems Operational"
                  : systemStatus === "DOWN"
                    ? "Service Disruption"
                    : "Degraded Performance"}
              </span>
            </button>
            {statusOpen && !showSuperAdminLink && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Activity className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  FleetPulse Cloud Status
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                  Region: Sydney AU (ap-southeast-2). Live telemetry ingestion and encrypted APIs are {systemStatus === "HEALTHY" ? "operating normally" : "experiencing intermittent issues"}.
                </p>
              </div>
            )}
          </div>

          {/* Global Search */}
          <form onSubmit={handleGlobalSearch} className="relative hidden xl:block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label="Global fleet search"
              className="w-44 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
            />
          </form>

          {/* Voice Search (Web Speech API) */}
          <VoiceSearchButton />

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-300 cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setBellOpen((o) => !o);
                setMenuOpen(false);
              }}
              aria-label="Notifications"
              className="group relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-red-500 hover:bg-red-50/60 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-red-400 cursor-pointer"
            >
              <ShieldAlert className="h-4 w-4 transition-transform duration-150 group-hover:scale-105" />
              {counts.unacknowledgedTotal > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#b91c1c] px-1 text-[9px] font-bold text-white tabular-nums">
                  {counts.unacknowledgedTotal > 99 ? "99+" : counts.unacknowledgedTotal}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-[#1E3354]">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Unacknowledged Alerts
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    {counts.unacknowledgedTotal}
                  </span>
                </div>
                <div className="mt-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between rounded-lg bg-red-50 px-2.5 py-1.5 dark:bg-red-950/40">
                    <span className="flex items-center gap-1.5 font-medium text-red-700 dark:text-red-300">
                      <AlertTriangle className="h-3.5 w-3.5" /> High Priority
                    </span>
                    <span className="font-bold text-red-700 dark:text-red-300 tabular-nums">
                      {counts.high}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-amber-50 px-2.5 py-1.5 dark:bg-amber-950/40">
                    <span className="font-medium text-amber-700 dark:text-amber-300">
                      Medium Priority
                    </span>
                    <span className="font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                      {counts.medium}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-slate-100 px-2.5 py-1.5 dark:bg-slate-800">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Low Priority
                    </span>
                    <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {counts.low}
                    </span>
                  </div>
                </div>
                <Link
                  href="/alerts"
                  onClick={() => setBellOpen(false)}
                  className="mt-3 block w-full rounded-lg bg-[#0B1E3B] py-1.5 text-center text-xs font-semibold text-white hover:bg-[#16335F]"
                >
                  Open Alerts Center
                </Link>
              </div>
            )}
          </div>

          {/* Profile Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen((o) => !o);
                setBellOpen(false);
              }}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-left hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0B1E3B] text-[10px] font-bold text-white">
                {initials}
              </span>
              <span className="hidden text-xs font-semibold text-slate-800 dark:text-slate-100 sm:inline">
                {userName}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
                <div className="border-b border-slate-100 px-3 py-2 dark:border-[#1E3354]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {userName}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {userEmail}
                  </div>
                </div>
                <div className="py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setPwdModalOpen(true);
                    }}
                    className="group flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#162C4D] cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-red-500 transition-transform duration-150 group-hover:scale-105" /> {t("changePassword")}
                  </button>
                  <Link
                    href="/settings?tab=profile"
                    scroll={false}
                    onClick={() => setMenuOpen(false)}
                    className="group flex items-center gap-2 rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#162C4D]"
                  >
                    <Palette className="h-3.5 w-3.5 text-slate-400 transition-transform duration-150 group-hover:scale-105" /> {t("customisation")}
                  </Link>
                  <Link
                    href="/settings?tab=general"
                    scroll={false}
                    onClick={() => setMenuOpen(false)}
                    className="group flex items-center gap-2 rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#162C4D]"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-blue-500 transition-transform duration-150 group-hover:scale-105" /> {t("setSubUser")}
                  </Link>
                  <Link
                    href="/settings?tab=developer"
                    scroll={false}
                    onClick={() => setMenuOpen(false)}
                    className="group flex items-center gap-2 rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#162C4D]"
                  >
                    <Webhook className="h-3.5 w-3.5 text-indigo-500 transition-transform duration-150 group-hover:scale-105" /> {t("applications")} ({appTier})
                  </Link>
                  <div className="mx-2 my-1 flex items-center justify-between gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10px] dark:bg-[#10213A]">
                    <span className="font-semibold text-slate-500">{t("defaultTier")}:</span>
                    <div className="flex gap-1">
                      {(["STANDARD", "PREMIUM"] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => {
                            setAppTier(tier);
                            try { window.localStorage.setItem("fleetpulse_app_tier", tier); } catch { /* ignore */ }
                          }}
                          className={`rounded px-1.5 py-0.5 font-bold cursor-pointer ${appTier === tier ? "bg-[#0B1E3B] text-white" : "text-slate-500"}`}
                        >
                          {tier === "STANDARD" ? "Std" : "Pro"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mx-2 my-1 flex items-center justify-between gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10px] dark:bg-[#10213A]">
                    <span className="flex items-center gap-1 font-semibold text-slate-500"><Globe className="h-3 w-3" />{t("language")}:</span>
                    <div className="flex gap-1">
                      {(["en", "ne", "hi"] as const).map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => {
                            setLocale(l);
                            try { window.localStorage.setItem("fleetpulse_locale", l); } catch { /* ignore */ }
                            window.dispatchEvent(new CustomEvent("fleetpulse-locale-change", { detail: l }));
                          }}
                          className={`rounded px-1.5 py-0.5 font-bold uppercase cursor-pointer ${locale === l ? "bg-[#1D4ED8] text-white" : "text-slate-500"}`}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  {isOwnerPlatform && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setViewAsCustomer(!viewAsCustomer);
                        if (!viewAsCustomer && pathname.startsWith("/admin")) {
                          router.push("/dashboard");
                        }
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 font-medium text-amber-800 hover:bg-amber-50 dark:text-amber-200 dark:hover:bg-amber-950/30 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {viewAsCustomer ? "Exit Customer Preview" : "View As Customer"}
                    </button>
                  )}
                  {showSuperAdminLink && (
                    <Link
                      href="/admin"
                      scroll={false}
                      onClick={() => setMenuOpen(false)}
                      className="group flex items-center gap-2 rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#162C4D]"
                    >
                      <Crown className="h-3.5 w-3.5 text-yellow-500 transition-transform duration-150 group-hover:scale-105" /> {t("superAdmin")}
                    </Link>
                  )}
                  <Link
                    href="/terms"
                    scroll={false}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#162C4D]"
                  >
                    <Scale className="h-3.5 w-3.5" /> {t("terms")}
                  </Link>
                </div>
                <div className="border-t border-slate-100 pt-1 dark:border-[#1E3354]">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" /> {t("logout")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Change Password Modal */}
      {pwdModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Change Password
              </h2>
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Minimum 10 characters with uppercase, lowercase, number, and symbol (bcrypt hashed).
            </p>
            <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
              <input
                required
                type="password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]"
              />
              <input
                required
                type="password"
                placeholder="New strong password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]"
              />
              {pwdFeedback && (
                <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {pwdFeedback}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwdModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
