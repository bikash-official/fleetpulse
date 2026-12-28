"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Activity,
  BarChart3,
  Pin,
  PinOff,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  BACKOFFICE_NAVIGATION_MODULES,
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  getViewModeServerSnapshot,
  getViewModeSnapshot,
  getVisibleNavigationModules,
  subscribeStoredUserRole,
  subscribeViewMode,
  type NavModule,
  type NavSubItem,
} from "@/lib/navigation";
import {
  getEffectiveRole,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  subscribeViewAs,
} from "@/lib/roles";

const PIN_STORAGE_KEY = "fleetpulse_icon_sidebar_pinned";
const OPEN_ID_STORAGE_KEY = "fleetpulse_icon_sidebar_open_id";
const RAIL_SCROLL_KEY = "fleetpulse_icon_sidebar_scroll";

function buildBackOfficeChildren(): NavSubItem[] {
  const items: NavSubItem[] = [];
  const seen = new Set<string>();
  for (const mod of BACKOFFICE_NAVIGATION_MODULES) {
    if (!seen.has(mod.href)) {
      seen.add(mod.href);
      items.push({
        label: mod.label === "Dashboard" ? "Overview" : mod.label,
        href: mod.href,
        icon: mod.icon,
        iconColor: mod.iconColor,
        railIconColor: mod.railIconColor,
      });
    }
    for (const child of mod.children ?? []) {
      if (!seen.has(child.href)) {
        seen.add(child.href);
        items.push(child);
      }
    }
  }
  return items;
}

const BACKOFFICE_SUBITEMS = buildBackOfficeChildren();

function readPinned(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PIN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readStoredOpenId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(OPEN_ID_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function IconSidebar() {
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
  const viewAsCustomer = useSyncExternalStore(
    subscribeViewAs,
    getViewAsSnapshot,
    getViewAsServerSnapshot,
  );

  const navRef = useRef<HTMLElement | null>(null);
  const asideRef = useRef<HTMLDivElement | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);
  const hoverOpenedRef = useRef<{ id: string; at: number } | null>(null);

  const [pinned, setPinned] = useState<boolean>(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [hoveredTooltip, setHoveredTooltip] = useState<{ label: string; top: number } | null>(null);

  // Hydrate persisted pin state once on client without SSR mismatch
  useEffect(() => {
    const savedPinned = readPinned();
    const savedId = readStoredOpenId();
    if (savedPinned) {
      void Promise.resolve().then(() => {
        setPinned(true);
        if (savedId) setOpenId(savedId);
      });
    }
  }, []);

  // Preserve icon rail scroll position across route transitions (prevents Super Admin scroll jump)
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    try {
      const saved = Number(window.sessionStorage.getItem(RAIL_SCROLL_KEY) ?? "0");
      if (Number.isFinite(saved) && saved > 0) {
        el.scrollTop = saved;
      }
    } catch {
      // ignore storage errors
    }
  }, [pathname]);

  // Close unpinned flyout on Escape or outside click
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openId && !pinned) {
        setOpenId(null);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (pinned || !openId) return;
      if (asideRef.current && !asideRef.current.contains(e.target as Node)) {
        setOpenId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [openId, pinned]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
    };
  }, []);

  const effectiveRole = role ? getEffectiveRole(role, viewAsCustomer) : null;
  const isSimple =
    viewMode === "CUSTOMER_SIMPLE" ||
    (!viewMode && Boolean(effectiveRole) && ["MANAGER", "DRIVER"].includes(effectiveRole ?? ""));

  const railModules: NavModule[] = useMemo(() => {
    const base = getVisibleNavigationModules(role, viewMode, viewAsCustomer).map((mod) =>
      mod.id === "admin"
        ? {
            ...mod,
            label: "Super Admin",
            children: BACKOFFICE_SUBITEMS,
          }
        : mod,
    );
    if (isSimple) return base;

    // Insert dedicated Charts shortcut icon directly after Reports for compact parity
    const reportsIdx = base.findIndex((m) => m.id === "reports");
    if (reportsIdx >= 0 && !base.some((m) => m.id === "charts-shortcut")) {
      const chartsMod: NavModule = {
        id: "charts-shortcut",
        label: "Charts",
        href: "/charts",
        icon: BarChart3,
        iconColor: "text-indigo-500",
        railIconColor: "text-indigo-400",
        group: "analytics",
      };
      return [...base.slice(0, reportsIdx + 1), chartsMod, ...base.slice(reportsIdx + 1)];
    }
    return base;
  }, [isSimple, role, viewMode, viewAsCustomer]);

  const isRouteActive = (href: string, exactOnly = false) => {
    if (href === "/dashboard" && pathname === "/") return true;
    if (pathname === href) return true;
    if (exactOnly) return false;
    return href !== "/" && pathname.startsWith(`${href}/`);
  };

  const isModuleActive = (mod: NavModule) => {
    if (mod.id === "admin") {
      return pathname === "/admin" || pathname.startsWith("/admin/");
    }
    if (mod.id === "charts-shortcut") {
      return pathname === "/charts";
    }
    if (mod.children && mod.children.length > 0) {
      return isRouteActive(mod.href, true) || mod.children.some((c) => isRouteActive(c.href, c.href === mod.href));
    }
    return isRouteActive(mod.href);
  };

  const activeFlyoutMod = useMemo(
    () => railModules.find((m) => m.id === openId && m.children && m.children.length > 0) ?? null,
    [railModules, openId],
  );

  const cancelHoverClose = () => {
    if (hoverCloseTimer.current) {
      window.clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };

  const scheduleHoverClose = () => {
    if (pinned) return;
    cancelHoverClose();
    hoverCloseTimer.current = window.setTimeout(() => {
      setOpenId(null);
      setHoveredTooltip(null);
    }, 180);
  };

  const persistOpenPreference = (nextPinned: boolean, nextId: string | null) => {
    try {
      window.localStorage.setItem(PIN_STORAGE_KEY, nextPinned ? "1" : "0");
      if (nextId) window.localStorage.setItem(OPEN_ID_STORAGE_KEY, nextId);
      else window.localStorage.removeItem(OPEN_ID_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const togglePin = () => {
    const nextPinned = !pinned;
    setPinned(nextPinned);
    persistOpenPreference(nextPinned, nextPinned ? openId : null);
  };

  const handleRailScroll = () => {
    if (!navRef.current) return;
    try {
      window.sessionStorage.setItem(RAIL_SCROLL_KEY, String(navRef.current.scrollTop));
    } catch {
      // ignore
    }
  };

  return (
    <div
      ref={asideRef}
      className="relative hidden md:flex h-screen shrink-0 select-none"
      onMouseLeave={scheduleHoverClose}
    >
      {/* Compact 70px Icon-Only Rail */}
      <aside
        aria-label="Primary FleetPulse navigation rail"
        className="z-40 flex h-screen w-[70px] shrink-0 flex-col items-center border-e border-[#16335F] bg-[#0B1E3B] text-slate-100"
      >
        <Link
          href={pathname.startsWith("/admin") ? "/admin" : "/dashboard"}
          scroll={false}
          aria-label="FleetPulse Home"
          className="flex h-16 w-full shrink-0 items-center justify-center border-b border-[#16335F] hover:bg-[#0E2548] transition-colors"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white shadow-[0_4px_14px_rgba(14,165,233,0.35)]">
            <Activity className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
          </div>
        </Link>

        <nav
          ref={navRef}
          onScroll={handleRailScroll}
          aria-label="FleetPulse icon modules"
          className="fp-dark-scroll flex w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto px-2 py-3"
        >
          {railModules.map((mod) => {
            const Icon = mod.icon;
            const hasChildren = Boolean(mod.children && mod.children.length > 0);
            const active = isModuleActive(mod);
            const isOpen = openId === mod.id && hasChildren;

            const handleEnter = (e: React.MouseEvent<HTMLElement>) => {
              cancelHoverClose();
              const rect = e.currentTarget.getBoundingClientRect();
              if (window.innerWidth >= 1024 && hasChildren) {
                if (openId !== mod.id) {
                  hoverOpenedRef.current = { id: mod.id, at: Date.now() };
                }
                setOpenId(mod.id);
                setHoveredTooltip(null);
              } else {
                setHoveredTooltip({ label: mod.label, top: rect.top + rect.height / 2 });
              }
            };

            const handleFocus = (e: React.FocusEvent<HTMLElement>) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setHoveredTooltip({ label: mod.label, top: rect.top + rect.height / 2 });
            };

            const baseClasses = `group relative flex h-11 w-11 items-center justify-center rounded-xl transition-all duration-200 ease-in-out cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              active || isOpen
                ? "bg-[#142C52] shadow-[0_0_16px_rgba(56,189,248,0.22)] ring-1 ring-inset ring-sky-400/30"
                : "hover:bg-[#112749]"
            }`;
            const iconClass = `h-5 w-5 transition-transform duration-150 group-hover:scale-105 ${
              mod.railIconColor ?? (active || isOpen ? "text-[#38BDF8]" : "text-slate-300")
            }`;

            if (hasChildren) {
              return (
                <button
                  key={mod.id}
                  type="button"
                  aria-label={mod.label}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  data-nav-id={mod.id}
                  onMouseEnter={handleEnter}
                  onMouseLeave={() => setHoveredTooltip(null)}
                  onFocus={handleFocus}
                  onBlur={() => setHoveredTooltip(null)}
                  onClick={() => {
                    const justHoveredOpen =
                      hoverOpenedRef.current?.id === mod.id &&
                      Date.now() - hoverOpenedRef.current.at < 500;
                    if (justHoveredOpen) {
                      hoverOpenedRef.current = null;
                      setOpenId(mod.id);
                      setHoveredTooltip(null);
                      return;
                    }
                    const next = openId === mod.id && !pinned ? null : mod.id;
                    setOpenId(next);
                    if (pinned) persistOpenPreference(true, next);
                    setHoveredTooltip(null);
                  }}
                  className={baseClasses}
                >
                  {(active || isOpen) && (
                    <span className="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r bg-[#38BDF8]" aria-hidden="true" />
                  )}
                  <Icon className={iconClass} aria-hidden="true" />
                  {mod.badge === "Live" && (
                    <span
                      className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#22c55e] ring-2 ring-[#0B1E3B] animate-pulse"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            }

            return (
              <Link
                key={mod.id}
                href={mod.href}
                scroll={false}
                aria-label={mod.label}
                aria-current={active ? "page" : undefined}
                data-nav-id={mod.id}
                onMouseEnter={handleEnter}
                onMouseLeave={() => setHoveredTooltip(null)}
                onFocus={handleFocus}
                onBlur={() => setHoveredTooltip(null)}
                onClick={() => {
                  if (!pinned) setOpenId(null);
                  setHoveredTooltip(null);
                }}
                className={baseClasses}
              >
                {active && (
                  <span className="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r bg-[#38BDF8]" aria-hidden="true" />
                )}
                <Icon className={iconClass} aria-hidden="true" />
                {mod.badge === "Live" && (
                  <span
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#22c55e] ring-2 ring-[#0B1E3B] animate-pulse"
                    aria-hidden="true"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div
          className="flex h-12 w-full shrink-0 items-center justify-center border-t border-[#16335F]"
          title="Sydney AU · ap-southeast-2"
        >
          <ShieldCheck className="h-4 w-4 text-[#22c55e]" aria-label="Tenant-scoped security active" />
        </div>
      </aside>

      {/* Floating Tooltip (shown when submenu panel is closed) */}
      {hoveredTooltip && (!activeFlyoutMod || hoveredTooltip.label !== activeFlyoutMod.label) && (
        <div
          role="tooltip"
          style={{ top: hoveredTooltip.top, left: 78 }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg border border-[#1E3A66] bg-[#081529] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl transition-opacity duration-150"
        >
          {hoveredTooltip.label}
        </div>
      )}

      {/* Expandable Slide-Out Submenu Drawer (Zero Layout Shift when unpinned) */}
      <div
        onMouseEnter={cancelHoverClose}
        onMouseLeave={scheduleHoverClose}
        className={`${
          pinned && activeFlyoutMod ? "relative" : "fixed left-[70px] top-0 bottom-0"
        } z-30 flex h-screen w-[220px] flex-col border-e border-[#16335F] bg-[#0D2345] text-slate-100 shadow-2xl transition-[transform,opacity] duration-200 ease-in-out ${
          activeFlyoutMod
            ? "translate-x-0 opacity-100 pointer-events-auto visible"
            : "-translate-x-4 opacity-0 pointer-events-none invisible"
        }`}
        aria-hidden={!activeFlyoutMod}
      >
        {activeFlyoutMod && (
          <>
            <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[#16335F] px-4">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-white">{activeFlyoutMod.label}</div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-sky-300/80">
                  {activeFlyoutMod.children?.length ?? 0} items
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={togglePin}
                  aria-label={pinned ? "Unpin submenu" : "Pin submenu open"}
                  title={pinned ? "Unpin submenu" : "Pin submenu open"}
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-[#16335F] hover:text-white cursor-pointer"
                >
                  {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenId(null);
                    if (pinned) {
                      setPinned(false);
                      persistOpenPreference(false, null);
                    }
                  }}
                  aria-label="Close submenu"
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-[#16335F] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="fp-dark-scroll flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
              {activeFlyoutMod.children?.map((child) => {
                const ChildIcon = child.icon;
                const activeChild = pathname === child.href;
                return (
                  <Link
                    key={child.href}
                    href={child.href}
                    scroll={false}
                    aria-current={activeChild ? "page" : undefined}
                    onClick={() => {
                      if (!pinned && window.innerWidth < 1024) {
                        setOpenId(null);
                      }
                    }}
                    className={`group flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      activeChild
                        ? "bg-[#1D4ED8] font-semibold text-white shadow-sm"
                        : "text-slate-200 hover:bg-[#14305B] hover:text-white"
                    }`}
                  >
                    <ChildIcon
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                        activeChild
                          ? "text-white"
                          : (child.railIconColor ?? activeFlyoutMod.railIconColor ?? "text-slate-300")
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{child.label}</div>
                      {child.description && (
                        <div className={`truncate text-[10px] ${activeChild ? "text-sky-100" : "text-slate-400"}`}>
                          {child.description}
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
