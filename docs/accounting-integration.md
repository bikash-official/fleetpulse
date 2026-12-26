# Accounting Integration (Xero & MYOB)
- **Model:** `AccountingConnection` (`accounting_connections`, AES-256-GCM encrypted token field).
- **Interface:** `AccountingProvider` (`syncInvoice`, `syncExpense`, `syncVehicleAsset`, `pullChartOfAccounts`).
- **Adapters:** `XeroAdapter` (OAuth2 PKCE) and `MyobAdapter` in `backend/src/enterprise/tier1.module.ts`. Both run in explicit `mock` mode locally until `XERO_CLIENT_ID` / `MYOB_CLIENT_ID` are set.
- **Endpoints:** `GET /api/accounting/status`, `POST /api/accounting/connect`, `PATCH /api/accounting/mapping`, `POST /api/accounting/sync-invoice/:id` (`AUS GST 10%`).
