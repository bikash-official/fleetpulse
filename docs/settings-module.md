# Settings Module (`SettingsModule` & `/settings`)

## Tabs
1. **General:** Users (sub-users), Objects editor (with immobilizer toggle), Alert Rules, Drivers.
2. **Master:** Announcements, Reminders, Rules summary, Utilization targets, Expense Categories, Trip rules, Send Command (logs to `CommandLog` with Teltonika D002 metadata).
3. **Address & Geofence:** Interactive MapLibre polygon geofence builder persisted to PostgreSQL (`DELETE /api/settings/geofences/:id`).
4. **Technical:** Field technicians, leave management (`technician_leaves`), dispatch tasks (`technician_tasks`).
5. **Billing:** SaaS Tariff Plans (`Starter A$49`, `Growth A$149`, `Business A$499`, `Enterprise A$1499`), 24 Parts, 5 Vendors.
6. **Bulk Action:** CSV preview + JSON bulk upsert (`POST /api/vehicles/bulk`) and multipart file upload (`POST /api/vehicles/bulk/upload` via `multer`).
7. **Developer:** SHA-256 hashed API Keys (`crypto.randomBytes`).
8. **Profile & AU:** Dark mode toggle (`localStorage`), tenant name, ATO ABN modulus-89 validation, Sydney `ap-southeast-2` residency note, AU GST (10%) tax invoices, and Audit Log.
