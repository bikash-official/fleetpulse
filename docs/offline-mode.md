# Offline Mode (Remote Australia)
- **Schema & Queue:** `apps/driver/src/offlineQueue.ts` mirrors `local_positions`, `local_dvir`, `local_elog`, and `mutation_queue` (pair with `expo-sqlite` in native EAS builds).
- **Conflict Resolution:** Last-write-wins using server UTC timestamp on reconnect.
- **Manager Offline Maps:** `@maplibre/maplibre-react-native` offline pack configuration ready for custom dev-client builds.
