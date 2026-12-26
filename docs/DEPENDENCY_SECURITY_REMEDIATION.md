# Dependency Security Remediation Report (Phase 11)

## 1. Before vs After (`backend/` `npm audit`)
| Severity | Before (`6ef19aa`) | After Removing `@nestjs/mau` |
|---|---|---|
| Critical | `0` | **`0`** |
| High | `4` (`tmp`, `undici`, `exceljs`, `unzipper`) | **`2`** (`exceljs`, `unzipper`) |
| Moderate | `2` (`@nestjs/mau`, `uuid`) | **`1`** (`uuid`) |
| Low | `4` (`@nestjs/cli`, `minimatch`, `inquirer`, `external-editor`) | **`2`** (`@nestjs/cli`, `minimatch`) |
| **Total** | **`10`** | **`5`** (`39` unused packages removed) |

## 2. Safe Remediation Applied
- Removed unused `devDependency` **`@nestjs/mau`** (`npm uninstall @nestjs/mau` — zero source imports in `backend/src/`). Eliminated `tmp` (High), `undici` (High), `@nestjs/mau` (Moderate), `inquirer` (Low), and `external-editor` (Low).

## 3. Documented Time-Limited Exceptions
| Package | Severity | Direct/Transitive | Attack Surface Check | Mitigation / Plan | Owner / Review Date |
|---|---|---|---|---|---|
| `exceljs@4.4.0` → `unzipper<=0.12.4` (Zip Slip) | High | Production (direct `exceljs`, transitive `unzipper`) | **Not reachable:** Codebase grep confirms `fuel.service.ts:1503` and `reports.service.ts:1542` call **`wb.xlsx.writeBuffer()` ONLY** (export-only; zero `.read()` / `.readFile()` / archive extraction). | Do NOT downgrade to `exceljs@1.7.0`. Keep CI `--audit-level=critical` failing; revisit upstream `exceljs` patch or replace with `xlsx`/streaming CSV writer. | FleetPulse Backend Lead · Review `2027-03-31` |
| `exceljs@4.4.0` → `uuid<11.1.1` | Moderate | Production transitive | Only internal export XML generation | Tracked alongside `exceljs` upgrade/replacement | Review `2027-03-31` |
| `@nestjs/cli` → `minimatch` | Low | Dev-only CLI | Build-time only, not bundled into runtime | Safe minor upgrade during scheduled tooling bump | Review `2027-03-31` |
