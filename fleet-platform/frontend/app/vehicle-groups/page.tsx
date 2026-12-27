"use client";

import { useState } from "react";
import useSWR from "swr";
import { FolderKanban, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  color: string;
  _count: { members: number };
  members: Array<{ vehicle: { id: string; registrationNumber: string; name: string; status: string } }>;
}

export default function VehicleGroupsPage() {
  const { data: groups = [], mutate } = useSWR<GroupRow[]>("/api/vehicle-groups", async (p: string) => {
    const r = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
    return r.ok ? r.json() : [];
  });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#1D4ED8");

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    await fetch(`${API_BASE_URL}/api/vehicle-groups`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined, color }),
    });
    setName("");
    setDescription("");
    await mutate();
  };

  const removeGroup = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/vehicle-groups/${id}`, { method: "DELETE", headers: getAuthHeaders() });
    await mutate();
  };

  return (
    <AppShell title="Vehicle Groups" subtitle="Organize fleet assets by operational division with color tags">
      <PageHeader breadcrumbs={[{ label: "Vehicles", href: "/vehicles" }, { label: "Groups" }]} title="Vehicle Groups" />

      <form onSubmit={(e) => void createGroup(e)} className="fp-card flex flex-wrap items-end gap-3 p-4 text-xs">
        <label className="block font-semibold">
          Group Name <span className="text-red-600">*</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sydney Refrigerated" className="mt-1 w-56 rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
        </label>
        <label className="block flex-1 min-w-[200px] font-semibold">
          Description
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
        </label>
        <label className="flex flex-col font-semibold">
          <span>Color</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 h-9 w-12 cursor-pointer rounded border border-slate-200 dark:border-[#1E3354]" />
        </label>
        <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Group
        </button>
      </form>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {groups.map((g) => (
          <div key={g.id} className="fp-card space-y-2 p-4 text-xs" style={{ borderTopWidth: "3px", borderTopColor: g.color }}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <FolderKanban className="h-4 w-4" style={{ color: g.color }} />
                {g.name}
              </div>
              <button type="button" aria-label={`Delete ${g.name}`} onClick={() => void removeGroup(g.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-slate-500">{g.description ?? "No description."}</p>
            <div className="font-mono text-[11px] font-semibold text-[#0B1E3B] dark:text-sky-200">{g._count.members} vehicles</div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
