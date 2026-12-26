# FleetPulse Mobile Apps (`apps/` pnpm Monorepo)

Expo SDK 52 monorepo with shared API client and FleetPulse navy design tokens.

## Workspace Layout
- `apps/driver/` — **FleetPulse Driver** (JWT login, RFID check-in, My Vehicle card, FleetPulse Location Protocol GPS ping via `expo-location`, long-press SOS panic button, 24h NHVR E-Log cycle, `expo-notifications`).
- `apps/manager/` — **FleetPulse Manager** (fleet list with status chips, vehicle detail with BMS/Fuel/OBD hooks, safety-confirmed `engineStop` D002 immobilizer, alerts feed + acknowledge, NHVR unlock queue).
- `apps/packages/api-client/` — Typed `FleetPulseClient` aligned to OpenAPI 3.1.0.
- `apps/packages/ui/` — Shared colors (`#0B1E3B` navy, status palette).

## Local Development
```powershell
cd apps
pnpm install
$env:EXPO_PUBLIC_API_URL = "http://<YOUR-LAN-IP>:3011"
$env:EXPO_PUBLIC_FleetPulse Location Protocol_URL = "http://<YOUR-LAN-IP>:5055"
pnpm driver:start   # or pnpm manager:start
```

## Native Prebuild & Store Release Checklist
```bash
cd apps/driver && npx expo prebuild --clean
npx eas build --platform android --profile production
npx eas build --platform ios --profile production
```
- **Apple Developer Program:** ~A$149/year (requires macOS / EAS Build for iOS IPA signing).
- **Google Play Console:** ~A$35 one-time (US$25 equivalent).
- **Store Listing Assets:** App icon 1024×1024, splash `#0B1E3B`, privacy nutrition labels declaring background GPS & driver fatigue tracking (AU Privacy Act 1988).
- **Current Host Environment Note:** This Windows build host has `pnpm` and `java` installed, but **no Android SDK / `adb` / `emulator`** and **no macOS iOS Simulator**. Install Android Studio (AVD) or use Expo Go / EAS cloud builds to complete physical emulator login and native `expo prebuild --clean` verification.
