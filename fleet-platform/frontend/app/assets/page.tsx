"use client";

import useSWR from "swr";
import { Box, Radio } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface AssetRow { id: string; name: string; type: string; serialNumber: string; status: string; lastLocation: string | null; lastSeenAt: string | null; assignedToVehicle: { registrationNumber: string } | null; beacons: Array<{ uuid: string; batteryLevel: number; rssi: number }>; }
interface BeaconRow { id: string; uuid: string; major: number; minor: number; batteryLevel: number; rssi: number; lastSeenAt: string | null; asset: { name: string } | null; }

export default function AssetsPage() {
  const { data: assets = [] } = useSWR<AssetRow[]>("/api/assets", fuelFetchJson);
  const { data: beacons = [] } = useSWR<BeaconRow[]>("/api/assets/beacons", fuelFetchJson);

  return (
    <AppShell title="Equipment, Trailers & BLE Beacons" subtitle="Non-powered asset tracking, movement history & Bluetooth beacon battery monitor">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Assets" }]} title="Asset Tracking & BLE Beacons" badge="Phase 6" description="Track trailers, generators, tools, and containers paired with Bluetooth beacons or GPS units." />
      <SummaryCardGrid columns={4} items={[
        { label: "Total Assets", value: assets.length, accent: "#0B1E3B", icon: Box },
        { label: "In Use", value: assets.filter((a) => a.status === "IN_USE").length, accent: "#22c55e" },
        { label: "BLE Beacons", value: beacons.length, accent: "#1D4ED8", icon: Radio },
        { label: "Low Battery (<35%)", value: beacons.filter((b) => b.batteryLevel < 35).length, accent: "#ef4444" },
      ]} />

      <DataTable title="Assets Registry" rows={assets} columns={[
        { key: "s", header: "Serial", render: (r) => <span className="font-mono font-semibold">{r.serialNumber}</span> },
        { key: "n", header: "Asset", render: (r) => r.name },
        { key: "t", header: "Type", render: (r) => r.type },
        { key: "st", header: "Status", render: (r) => r.status },
        { key: "v", header: "Assigned Vehicle", render: (r) => r.assignedToVehicle?.registrationNumber ?? "—" },
        { key: "l", header: "Last Location", render: (r) => r.lastLocation ?? "—" },
      ]} />

      <DataTable title="BLE Beacons" rows={beacons} columns={[
        { key: "u", header: "UUID", render: (r) => <span className="font-mono text-[10px]">{r.uuid}</span> },
        { key: "a", header: "Asset", render: (r) => r.asset?.name ?? "Unpaired" },
        { key: "b", header: "Battery", align: "right", render: (r) => <span className={r.batteryLevel < 35 ? "font-bold text-red-600" : ""}>{r.batteryLevel}%</span> },
        { key: "r", header: "RSSI", align: "right", render: (r) => `${r.rssi} dBm` },
      ]} />
    </AppShell>
  );
}
