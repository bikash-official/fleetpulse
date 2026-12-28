"use client";

import { BottomNav } from "./BottomNav";
import { CommandPalette } from "./CommandPalette";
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
  return (
    <div className="flex h-screen w-full overflow-hidden bg-white dark:bg-[#071222]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[120] focus:rounded-lg focus:bg-[#0B1E3B] focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>
      <OfflineBanner />
      <IconSidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar title={title} subtitle={subtitle} actions={actions} />
        {fullBleed ? (
          <main id="main-content" className="fp-no-pull-refresh flex min-h-0 flex-1 flex-col overflow-hidden pb-16 md:pb-0">
            {children}
          </main>
        ) : (
          <main id="main-content" className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[1440px] space-y-6 p-4 pb-24 sm:p-6 md:pb-6">
              {children}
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
