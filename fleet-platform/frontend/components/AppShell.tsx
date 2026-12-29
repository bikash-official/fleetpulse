"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Eye, ShieldCheck } from "lucide-react";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import {
  canAccessRoute,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  isPlatformOwnerRole,
  setViewAsCustomer,
  subscribeViewAs,
} from "@/lib/roles";
import { BottomNav } from "./BottomNav";
import { CommandPalette } from "./CommandPalette";
import { ErrorBoundary } from "./ErrorBoundary";
import { IconSidebar } from "./IconSidebar";
import { OfflineBanner } from "./OfflineBanner";
import { OnboardingWizard } from "./OnboardingWizard";
import { PwaRegister } from "./PwaRegister";
import { Topbar } from "./Topbar";

interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  fullBleed?: boolean;
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
  fullBleed = false,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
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

  const isAllowed = canAccessRoute(role, pathname, viewAsCustomer);
  const showPreviewBanner = isPlatformOwnerRole(role) && viewAsCustomer;

  useEffect(() => {
    const liveRole = getStoredUserRoleSnapshot();
    const liveViewAs = getViewAsSnapshot();
    if (!canAccessRoute(liveRole, pathname, liveViewAs)) {
      const target = pathname === "/pair-device" || pathname.startsWith("/pair-device/") ? "/vehicles" : "/dashboard";
      router.replace(target);
    }
  }, [pathname, router, role, viewAsCustomer]);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white dark:bg-[#071222]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[120] focus:rounded-lg focus:bg-[#0B1E3B] focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>
      <IconSidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <OfflineBanner />
        {showPreviewBanner && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-100"
          >
            <span className="flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Previewing Customer Admin view — platform tools, registry, and ports are hidden.
            </span>
            <button
              type="button"
              onClick={() => setViewAsCustomer(false)}
              className="shrink-0 rounded-md bg-[#0B1E3B] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#16335F] cursor-pointer"
            >
              Exit Preview
            </button>
          </div>
        )}
        <Topbar title={title} subtitle={subtitle} actions={actions} />
        {!isAllowed ? (
          <main id="main-content" className="flex flex-1 items-center justify-center p-6">
            <div className="fp-card flex max-w-md flex-col items-center gap-2 p-6 text-center text-xs">
              <ShieldCheck className="h-6 w-6 text-[#0B1E3B] dark:text-sky-300" aria-hidden="true" />
              <div className="text-sm font-bold text-slate-900 dark:text-white">Redirecting to your workspace</div>
              <p className="text-slate-600 dark:text-slate-300">
                This area is restricted to platform administrators.
              </p>
            </div>
          </main>
        ) : fullBleed ? (
          <main id="main-content" className="fp-no-pull-refresh flex min-h-0 flex-1 flex-col overflow-hidden pb-16 md:pb-0">
            <ErrorBoundary key={pathname}>{children}</ErrorBoundary>
          </main>
        ) : (
          <main id="main-content" className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[1440px] space-y-6 p-4 pb-24 sm:p-6 md:pb-6">
              <ErrorBoundary key={pathname}>{children}</ErrorBoundary>
            </div>
          </main>
        )}
      </div>
      <BottomNav />
      <CommandPalette />
      <OnboardingWizard />
      <PwaRegister />
    </div>
  );
}
