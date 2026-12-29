"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronRight, Menu, X } from "lucide-react";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  getViewModeServerSnapshot,
  getViewModeSnapshot,
  getVisibleNavigationModules,
  subscribeStoredUserRole,
  subscribeViewMode,
} from "@/lib/navigation";
import {
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  subscribeViewAs,
} from "@/lib/roles";

export function MobileDrawer() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ fuel: true });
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

  const modules = getVisibleNavigationModules(role, viewMode, viewAsCustomer);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open FleetPulse menu"
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 select-none md:hidden dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-900/60 backdrop-blur-xs md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="FleetPulse navigation drawer"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex h-full w-76 max-w-[85vw] flex-col bg-[#0B1E3B] text-white shadow-2xl"
            style={{
              paddingTop: "env(safe-area-inset-top, 0px)",
              paddingBottom: "env(safe-area-inset-bottom, 0px)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#16335F] px-5 py-4">
              <span className="text-base font-bold">FleetPulse Menu</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {modules.map((mod) => {
                const Icon = mod.icon;
                const hasChildren = Boolean(mod.children?.length);
                const isOpen = Boolean(expanded[mod.id]);
                return (
                  <div key={mod.id} className="space-y-0.5">
                    <div className="flex items-center justify-between rounded-lg hover:bg-[#142C52]">
                      <Link
                        href={mod.href}
                        onClick={() => setOpen(false)}
                        className="flex min-h-[44px] flex-1 items-center gap-2.5 px-3 text-sm font-medium text-slate-100 select-none"
                      >
                        <Icon className="h-4 w-4 text-sky-300" aria-hidden="true" />
                        <span>{mod.label}</span>
                      </Link>
                      {hasChildren && (
                        <button
                          type="button"
                          aria-label={`${isOpen ? "Collapse" : "Expand"} ${mod.label}`}
                          onClick={() =>
                            setExpanded((p) => ({ ...p, [mod.id]: !isOpen }))
                          }
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-300 cursor-pointer"
                        >
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </div>
                    {hasChildren && isOpen && (
                      <div className="ms-5 space-y-0.5 border-s border-[#1E3A66] ps-2.5">
                        {mod.children!.map((child, idx, arr) => {
                          const prevSection = idx > 0 ? arr[idx - 1]?.section : undefined;
                          const showSection = Boolean(child.section && child.section !== prevSection);
                          return (
                            <div key={child.href}>
                              {showSection && (
                                <div className="mt-2 px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  {child.section}
                                </div>
                              )}
                              <Link
                                href={child.href}
                                onClick={() => setOpen(false)}
                                className="flex min-h-[40px] items-center rounded-md px-2.5 text-xs font-medium text-slate-300 hover:bg-[#142C52] hover:text-white"
                              >
                                {child.label}
                              </Link>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
