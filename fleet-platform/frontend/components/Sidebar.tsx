"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { Activity, ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import {
  BACKOFFICE_NAVIGATION_MODULES,
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  getViewModeServerSnapshot,
  getViewModeSnapshot,
  getVisibleNavigationModules,
  NAV_GROUPS,
  subscribeStoredUserRole,
  subscribeViewMode,
  type NavModule,
} from "@/lib/navigation";

export function Sidebar() {
  const tBrand = useTranslations("brand");
  const pathname = usePathname();
  const role = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const viewMode = useSyncExternalStore(
    subscribeViewMode,
    getViewModeSnapshot,
    getViewModeServerSnapshot,
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ fuel: true });

  const isSimple =
    viewMode === "CUSTOMER_SIMPLE" ||
    (!viewMode && Boolean(role) && ["DISPATCHER", "CUSTOMER", "DRIVER"].includes((role ?? "").toUpperCase()));
  const inBackOffice = !isSimple && (pathname === "/admin" || pathname.startsWith("/admin/"));
  const canSeeBackOffice = !isSimple && (!role || ["SUPER_ADMIN", "OWNER", "ADMIN"].includes(role.toUpperCase()));
  const modules = inBackOffice ? BACKOFFICE_NAVIGATION_MODULES : getVisibleNavigationModules(role, viewMode);

  const isRouteActive = (href: string, exactOnly = false) => {
    if (href === "/dashboard" && pathname === "/") return true;
    if (pathname === href) return true;
    if (exactOnly) return false;
    return href !== "/" && pathname.startsWith(`${href}/`);
  };

  const renderModule = (mod: NavModule) => {
    const Icon = mod.icon;
    const hasChildren = Boolean(mod.children && mod.children.length > 0);
    const anyChildActive =
      mod.children?.some((c) => isRouteActive(c.href, c.href === mod.href)) ?? false;
    const activeSelf = isRouteActive(mod.href, hasChildren);
    const isExpanded = Boolean(expanded[mod.id] || anyChildActive);

    return (
      <div key={mod.id} className="space-y-0.5">
        <div
          className={`group flex items-center justify-between rounded-lg transition-all duration-150 ${
            activeSelf || anyChildActive
              ? "border-s-[3px] border-[#38BDF8] bg-[#142C52] text-white shadow-[0_0_18px_rgba(56,189,248,0.16)]"
              : "border-s-[3px] border-transparent text-slate-300 hover:bg-[#112749] hover:text-white"
          }`}
        >
          <Link
            href={mod.href}
            aria-current={activeSelf ? "page" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-[13px] font-medium"
          >
            <Icon
              className={`h-4 w-4 shrink-0 transition-colors ${
                activeSelf || anyChildActive
                  ? "text-[#38BDF8]"
                  : "text-slate-400 group-hover:text-slate-200"
              }`}
              aria-hidden="true"
            />
            <span className="truncate">{mod.label}</span>
          </Link>

          <div className="flex shrink-0 items-center gap-0.5 pr-1.5">
            {mod.badge && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ring-1 ring-inset ${
                  mod.badge === "Live"
                    ? "bg-[#22c55e]/20 text-[#4ade80] ring-[#22c55e]/35"
                    : "bg-sky-500/20 text-sky-300 ring-sky-400/35"
                }`}
              >
                {mod.badge === "Live" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e] animate-pulse" />
                )}
                {mod.badge}
              </span>
            )}
            {hasChildren && (
              <button
                type="button"
                aria-label={`${isExpanded ? "Collapse" : "Expand"} ${mod.label}`}
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpanded((prev) => ({ ...prev, [mod.id]: !isExpanded }))
                }
                className="rounded p-1 text-slate-400 hover:bg-[#1B3A6B] hover:text-white cursor-pointer"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="ms-5 space-y-0.5 border-s border-[#1E3A66] ps-2.5 py-0.5">
            {mod.children!.map((child) => {
              const ChildIcon = child.icon;
              const activeChild = pathname === child.href;
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  aria-current={activeChild ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                    activeChild
                      ? "bg-[#1A3968] text-sky-200"
                      : "text-slate-300/90 hover:bg-[#112749] hover:text-white"
                  }`}
                >
                  <ChildIcon className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span className="truncate">{child.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="hidden lg:flex h-screen w-[272px] shrink-0 flex-col border-e border-[#16335F] bg-[#0B1E3B] text-slate-100 select-none">
      <Link
        href={inBackOffice ? "/admin" : "/dashboard"}
        className="flex items-center gap-3 border-b border-[#16335F] px-5 py-4 hover:bg-[#0E2548] transition-colors"
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white shadow-[0_4px_14px_rgba(14,165,233,0.35)]">
          <Activity className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
        </div>
        <div className="flex flex-col leading-tight">
          <span className="text-[17px] font-bold tracking-tight text-white">
            {tBrand("name")}
          </span>
          <span className="text-[10.5px] font-medium text-sky-300/80">
            {inBackOffice ? "Global SaaS Back Office" : tBrand("subtitle")}
          </span>
        </div>
      </Link>

      {canSeeBackOffice && (
        <div className="grid grid-cols-2 gap-1 border-b border-[#16335F] bg-[#081529] p-2 text-[10.5px] font-semibold">
          <Link
            href="/dashboard"
            className={`rounded-md py-1.5 text-center transition-colors ${
              !inBackOffice ? "bg-[#1D4ED8] text-white shadow-sm" : "text-slate-400 hover:text-white"
            }`}
          >
            Fleet Ops
          </Link>
          <Link
            href="/admin"
            className={`rounded-md py-1.5 text-center transition-colors ${
              inBackOffice ? "bg-[#1D4ED8] text-white shadow-sm" : "text-slate-400 hover:text-white"
            }`}
          >
            Back Office
          </Link>
        </div>
      )}

      <nav
        aria-label="FleetPulse navigation"
        className="fp-dark-scroll flex-1 overflow-y-auto px-3 py-3 space-y-4"
      >
        {NAV_GROUPS.map((group) => {
          const groupMods = modules.filter((m) => m.group === group.id);
          if (groupMods.length === 0) return null;
          return (
            <div key={group.id} className="space-y-1">
              <div className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400/80">
                {group.label}
              </div>
              {groupMods.map(renderModule)}
            </div>
          );
        })}
      </nav>

      <div className="m-3 rounded-xl border border-[#1E3A66] bg-[#102546] p-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#22c55e]" aria-hidden="true" />
          <span className="truncate">{tBrand("regionLabel")}</span>
        </div>
        <p className="mt-1 truncate font-mono text-[10.5px] text-slate-400">
          ap-southeast-2 · tenant scoped
        </p>
      </div>
    </aside>
  );
}
