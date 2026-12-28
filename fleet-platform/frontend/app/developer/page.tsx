"use client";

import { useState } from "react";
import { Code2, KeyRound, Plus, Send, Trash2, Webhook } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { API_BASE_URL, DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface OpenApiSpec {
  openapi: string;
  info: { title: string; version: string; description: string };
  tags: Array<{ name: string }>;
  paths: Record<string, Record<string, { tags?: string[]; summary?: string }>>;
}

interface WebhookRow {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
}

interface DeliveryRow {
  id: string;
  event: string;
  signature: string;
  statusCode: number | null;
  attempts: number;
  status: string;
  deliveredAt: string;
}

export default function DeveloperPortalPage() {
  const specRes = useApiResource<OpenApiSpec>("/api/developer/openapi.json");
  const hooksRes = useApiResource<WebhookRow[]>("/api/developer/webhooks");
  const delivRes = useApiResource<DeliveryRow[]>("/api/developer/webhooks/deliveries");
  const spec = specRes.data;
  const webhooks = hooksRes.data ?? [];
  const deliveries = delivRes.data ?? [];
  const mutateHooks = hooksRes.mutate;
  const mutateDeliv = delivRes.mutate;
  const [url, setUrl] = useState("https://example.com/webhooks/fleetpulse");
  const [events, setEvents] = useState<string[]>(["alert.created", "position.updated", "device.offline"]);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string>("ALL");

  const addWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetchWithAuthRetry("/api/developer/webhooks", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, events }),
    });
    if (res.ok) {
      const created = await res.json();
      setNotice(`Registered webhook! Signing secret (shown once): ${created.secret}`);
      await mutateHooks();
    } else {
      setNotice(`Failed to register webhook (HTTP ${res.status}).`);
    }
  };

  const testHook = async (id: string) => {
    const res = await fetchWithAuthRetry(`/api/developer/webhooks/${id}/test`, DEFAULT_TENANT_ID, {
      method: "POST",
    });
    if (res.ok) {
      const d = await res.json();
      setNotice(`Test delivery ${d.status} after ${d.attempts} attempt(s) — sig ${String(d.signature).slice(0, 24)}...`);
      await mutateDeliv();
    }
  };

  const deleteHook = async (id: string) => {
    await fetchWithAuthRetry(`/api/developer/webhooks/${id}`, DEFAULT_TENANT_ID, { method: "DELETE" });
    await mutateHooks();
  };

  const entries = Object.entries(spec?.paths ?? {}).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, meta]) => ({
      path,
      method: method.toUpperCase(),
      tag: meta.tags?.[0] ?? "General",
      summary: meta.summary ?? "",
    })),
  );
  const visible = selectedTag === "ALL" ? entries : entries.filter((e) => e.tag === selectedTag);

  return (
    <AppShell
      title="Developer Portal & OpenAPI 3.1"
      subtitle="Interactive REST specification, HMAC-SHA256 webhooks with 3× backoff, and scoped API keys"
    >
      <ResourceStatusBanner resources={[specRes, hooksRes, delivRes]} />
      {notice && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 font-mono text-xs text-blue-900 break-all">
          {notice}
        </div>
      )}

      {/* Scopes Overview */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
        {[
          ["READ_TELEMETRY", "Vehicles, positions, routes, BMS, OBD, temp"],
          ["SEND_COMMAND", "Immobilizer (D002), E-Lock, locate ping"],
          ["READ_REPORTS", "All 17 categories + PDF/XLSX/CSV exports"],
          ["FULL", "Unrestricted tenant programmatic access"],
        ].map(([scope, desc]) => (
          <div key={scope} className="fp-card p-4">
            <div className="flex items-center gap-1.5 font-mono font-bold text-[#1D4ED8]">
              <KeyRound className="h-3.5 w-3.5" /> {scope}
              <PrivacyLockBadge />
            </div>
            <p className="mt-1 text-slate-500">{desc}</p>
          </div>
        ))}
      </section>

      {/* OpenAPI 3.1 Explorer */}
      <section className="fp-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Code2 className="h-4 w-4 text-[#1D4ED8]" /> OpenAPI {spec?.openapi ?? "3.1.0"} Reference
          </div>
          <a
            href={`${API_BASE_URL}/api/developer/openapi.json`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50"
          >
            Download openapi.json
          </a>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {["ALL", ...(spec?.tags ?? []).map((t) => t.name)].map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                selectedTag === tag ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-[#1E3354] dark:border-[#1E3354] text-xs">
          {visible.map((e) => (
            <div key={`${e.method}-${e.path}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  e.method === "GET" ? "bg-emerald-50 text-emerald-700"
                  : e.method === "POST" ? "bg-blue-50 text-blue-700"
                  : "bg-amber-50 text-amber-700"
                }`}>{e.method}</span>
                <span className="font-mono font-semibold">{e.path}</span>
              </div>
              <span className="text-slate-500">{e.summary}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Webhooks Manager */}
      <section className="fp-card p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Webhook className="h-4 w-4 text-[#1D4ED8]" /> Outbound Webhooks (HMAC-SHA256 · 3× retry backoff)
        </div>
        <form onSubmit={addWebhook} className="flex flex-wrap gap-2 text-xs">
          <input required aria-label="Webhook endpoint URL" value={url} onChange={(e) => setUrl(e.target.value)} className="flex-1 min-w-60 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
          <div className="flex items-center gap-2">
            {["alert.created", "position.updated", "device.offline"].map((ev) => (
              <label key={ev} className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={events.includes(ev)}
                  onChange={() => setEvents((p) => (p.includes(ev) ? p.filter((x) => x !== ev) : [...p, ev]))}
                />
                <span>{ev}</span>
              </label>
            ))}
          </div>
          <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Register Webhook
          </button>
        </form>

        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
              <tr>
                <th className="px-3 py-2">URL</th>
                <th className="px-3 py-2">Events</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {(webhooks ?? []).length === 0 ? (
                <tr><td colSpan={3} className="py-6 text-center text-slate-400">No webhooks configured yet.</td></tr>
              ) : (webhooks ?? []).map((w) => (
                <tr key={w.id}>
                  <td className="px-3 py-2 font-mono">{w.url}</td>
                  <td className="px-3 py-2">{w.events.join(", ")}</td>
                  <td className="px-3 py-2 text-right space-x-1">
                    <button type="button" onClick={() => void testHook(w.id)} className="inline-flex items-center gap-1 rounded bg-[#1D4ED8] px-2 py-1 text-[10px] font-bold text-white cursor-pointer">
                      <Send className="h-3 w-3" /> Test Fire
                    </button>
                    <button type="button" onClick={() => void deleteHook(w.id)} className="inline-flex rounded border border-rose-200 px-2 py-1 text-[10px] text-rose-600 cursor-pointer">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {(deliveries ?? []).length > 0 && (
          <div className="space-y-1 text-[11px]">
            <div className="font-bold text-slate-600">Recent Delivery Attempts</div>
            {(deliveries ?? []).slice(0, 8).map((d) => (
              <div key={d.id} className="flex flex-wrap justify-between gap-2 rounded bg-slate-50 px-3 py-1.5 font-mono dark:bg-[#10213A]">
                <span>{d.event} · {d.status} ({d.attempts} try)</span>
                <span className="truncate text-slate-500">{d.signature.slice(0, 28)}…</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
