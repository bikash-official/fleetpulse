"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Search } from "lucide-react";
import {
  getFlattenedNavigationItems,
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  getViewModeServerSnapshot,
  getViewModeSnapshot,
  subscribeStoredUserRole,
  subscribeViewMode,
} from "@/lib/navigation";
import {
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  subscribeViewAs,
} from "@/lib/roles";

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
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

  const items = useMemo(
    () => getFlattenedNavigationItems(role, viewMode, viewAsCustomer),
    [role, viewMode, viewAsCustomer],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-slate-900/55 pt-24 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="FleetPulse Command Palette">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-[#1E3354]">
            <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <Command.Input
              autoFocus
              placeholder="Jump to module or page (Esc to close)..."
              className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
            />
          </div>
          <Command.List className="max-h-80 overflow-y-auto p-2 text-xs">
            <Command.Empty className="py-6 text-center text-slate-400">
              No matching FleetPulse routes.
            </Command.Empty>
            {items.map((item) => (
              <Command.Item
                key={item.href}
                value={`${item.label} ${item.group} ${item.description ?? ""}`}
                onSelect={() => {
                  setOpen(false);
                  router.push(item.href);
                }}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-slate-800 aria-selected:bg-[#0B1E3B] aria-selected:text-white dark:text-slate-100"
              >
                <span className="truncate font-medium">{item.label}</span>
                <span className="shrink-0 text-[10px] opacity-65">{item.group}</span>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
