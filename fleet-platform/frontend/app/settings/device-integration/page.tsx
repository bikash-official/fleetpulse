import { AppShell } from "@/components/AppShell";
import { DeviceIntegrationConsole } from "@/components/settings/DeviceIntegrationConsole";

export default function DeviceIntegrationSettingsPage() {
  return (
    <AppShell
      title="Settings · Device Integration"
      subtitle="Protocol families, GPS tracker models, wiring references & ingestion endpoints"
    >
      <DeviceIntegrationConsole />
    </AppShell>
  );
}
