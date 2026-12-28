# FleetPulse — Compact Icon-Based Navigation Redesign & Migration Guide

**Updated:** 2026-12-28 | **Branch:** `feat/enterprise-operations-and-backoffice`

## 1. Overview

FleetPulse replaced the wide `272px` text sidebar with a compact **`70px` icon-only rail** ([IconSidebar.tsx](../fleet-platform/frontend/components/IconSidebar.tsx)) paired with a slide-out **`220px` submenu panel**, keeping maximum viewport space for live tracking maps, analytics walls, and data grids.

> The legacy [Sidebar.tsx](../fleet-platform/frontend/components/Sidebar.tsx) file remains untouched on disk for additive rollback safety, while [AppShell.tsx](../fleet-platform/frontend/components/AppShell.tsx) mounts `IconSidebar`.

## 2. Core Capabilities

- **Compact `70px` Rail:** Clean `44×44px` `lucide-react` icon tiles for Dashboard, Live Tracking (live pulse dot), Vehicles & Assets, Fuel Management, Drivers & Safety, Alerts & Control, Telemetry & Maintenance, Reports, Charts (direct shortcut), Finance & Support, Settings, and **Super Admin** (visible only to `SUPER_ADMIN`, `OWNER`, and `ADMIN` roles).
- **Hover Tooltips:** Hovering or focusing any icon displays a crisp dark floating tooltip (`role="tooltip"`) to its right showing the full module name.
- **Zero-CLS Slide-Out Submenus (`220px`):**
  - **Desktop (`>= 1024px`):** Hover or click an icon to slide open its submenu (`200ms ease-in-out` transform/opacity transition).
  - **Tablet (`768px–1023px`):** Tap an icon to toggle its submenu.
  - **Mobile (`< 768px`):** Uses `BottomNav` + hamburger `MobileDrawer`.
  - **Pin Preference:** Click the Pin icon inside any open submenu to dock it open; persisted in `localStorage` (`fleetpulse_icon_sidebar_pinned`, `fleetpulse_icon_sidebar_open_id`).
- **Auto-Breadcrumbs:** [Topbar.tsx](../fleet-platform/frontend/components/Topbar.tsx) displays contextual breadcrumbs (e.g., `Settings › General`, `Super Admin › Manage Customers`) whenever a nested route is active.
- **Scroll Preservation:** Every navigation link uses Next.js `scroll={false}`, the icon rail never swaps DOM arrays when switching into `/admin/**`, and rail scroll offset is saved in `sessionStorage` (`fleetpulse_icon_sidebar_scroll`). Clicking **Super Admin** never triggers a reload or scroll jump.
- **`CUSTOMER_SIMPLE` Mode:** Automatically collapses the rail to 5 icons (`Dashboard`, `Live Tracking`, `Reports`, `Alerts`, `Profile`).

## 3. Existing User Migration Guide

1. **Where did my full menu go?** Move your cursor over (or tap) any icon on the left `70px` navy rail to reveal every submenu item with its description.
2. **How do I keep a submenu open?** Click the **Pin** button in the top-right corner of the slide-out drawer. Click **Unpin** or `Esc` to collapse it back to the compact rail.
3. **Where is Back Office / Super Admin?** Admins see the **Shield** icon at the bottom of the rail. Hover or click it to access Overview, Manage Customers, Manage Users, Partners, Vehicles, Devices, Troubleshoot, Subscriptions, Support, and Logs.
4. **Quick keyboard navigation:** Press `Ctrl+K` / `Cmd+K` to jump to any page by name via the Command Palette, or `Esc` to close an unpinned submenu.
