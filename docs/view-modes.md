# Application View Modes (`FULL` vs `CUSTOMER_SIMPLE`)

FleetPulse supports two progressive-disclosure interface modes so fleet owners who only need live trucks, reports, and alerts are not overwhelmed by hardware configuration screens.

## Modes

| Mode | Audience | Navigation & Columns |
|---|---|---|
| `FULL` | Fleet admins, integrators, operations engineers | Complete `Fleet Ops` and `Back Office` sections, 18-column `/vehicles` grid, `/pair-device`, `/vehicle-groups`, sensor catalog, gateway, and admin screens. |
| `CUSTOMER_SIMPLE` | End customers, viewers, dispatchers, drivers | Collapses the sidebar to 5 modules (`Dashboard`, `Live Tracking`, `Reports`, `Alerts`, `Profile`), hides `Back Office`, and strips hardware/device-only columns from `/vehicles`. |

## Precedence Rules (`resolveEffectiveViewMode`)

Implemented in [view-mode.service.ts](../backend/src/vehicles/view-mode.service.ts):

1. **User override (`users.viewMode`)**: Explicit user preference (`FULL` or `CUSTOMER_SIMPLE`) wins first.
2. **Tenant default (`tenants.viewMode`)**: If set to `CUSTOMER_SIMPLE`, applies to non-admin roles (`SUPER_ADMIN`, `OWNER`, and `ADMIN` retain `FULL` unless personally overridden).
3. **Role default**: `VIEWER`, `DISPATCHER`, `CUSTOMER`, `DRIVER`, and `READ_ONLY` default to `CUSTOMER_SIMPLE`.
4. **Fallback**: Tenant default (`FULL`).

## API Endpoints

- `GET /api/view-mode` — Returns `{ mode, source, userOverride, tenantDefault, role }`.
- `PATCH /api/view-mode` — Persists the signed-in user's preference (`FULL` | `CUSTOMER_SIMPLE`).
- `PATCH /api/view-mode/tenant` — Tenant default update, restricted via `@Roles('SUPER_ADMIN', 'OWNER', 'ADMIN')`.

## Client Sync

1. Navigate to **Settings → Profile** (`/settings/profile`).
2. Toggle **Application View Mode** between **Standard** (`CUSTOMER_SIMPLE`) and **Premium** (`FULL`).
3. The UI sends `PATCH /api/view-mode`, saves `fleetpulse_view_mode` to local storage, and dispatches the `fleetpulse:viewmode` event so `Sidebar` and `/vehicles` re-render immediately without a page reload.

> **Security Note:** View mode is a UX preference, not an authorization boundary. Backend routes still enforce JWT authentication, `@Roles`, and tenant isolation independently.
