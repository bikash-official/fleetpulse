"use client";

import { useState } from "react";
import useSWR from "swr";
import { Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { fuelFetchJson } from "@/lib/fuel-api";

interface AddrRow { id: string; code: string; name: string; category: string; address: string; latitude: number | null; longitude: number | null; }

export default function AddressesPage() {
  const { data, isLoading, error, mutate } = useSWR<AddrRow[]>("/api/addresses", (p: string) => fuelFetchJson<AddrRow[]>(p));
  const [name, setName] = useState("");
  const [category, setCategory] = useState("DEPOT");
  const [address, setAddress] = useState("");

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    await fuelFetchJson("/api/addresses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, category, address }),
    });
    setName(""); setAddress("");
    await mutate();
  };

  const remove = async (id: string) => {
    await fuelFetchJson(`/api/addresses/${id}`, { method: "DELETE" });
    await mutate();
  };

  return (
    <AppShell title="Address Book" subtitle="Saved depots, ports, terminals, customer sites & workshops">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Address Book" }]} title="Address Book" description="Maintain reusable addresses linked to geofences, trips, and dispatch routes." />
      <form onSubmit={add} className="fp-card flex flex-wrap items-end gap-3 p-4 text-xs">
        <label className="flex-1 min-w-[160px]">Name *<input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
        <label className="min-w-[120px]">Category
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5">
            {["DEPOT", "PORT", "AIRPORT", "CUSTOMER", "WORKSHOP"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex-[2] min-w-[220px]">Street Address *<input required value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
        <button type="submit" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer"><Plus className="h-3.5 w-3.5" /> Add</button>
      </form>
      <DataTable
        title="Saved Addresses"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data ?? []}
        columns={[
          { key: "code", header: "Code", render: (a) => <span className="font-mono text-[11px]">{a.code}</span> },
          { key: "name", header: "Name", render: (a) => <span className="font-semibold">{a.name}</span> },
          { key: "cat", header: "Category", render: (a) => a.category },
          { key: "addr", header: "Address", render: (a) => a.address },
          { key: "coords", header: "Coords", render: (a) => (a.latitude != null ? `${a.latitude.toFixed(4)}, ${a.longitude?.toFixed(4)}` : "—") },
          { key: "del", header: "", align: "right", render: (a) => <button type="button" aria-label={`Delete ${a.name}`} onClick={() => remove(a.id)} className="rounded p-1 text-red-600 hover:bg-red-50 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button> },
        ]}
      />
    </AppShell>
  );
}
