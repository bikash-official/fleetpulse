"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Activity, BookOpen, ExternalLink, LifeBuoy, PlayCircle, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface HealthRes {
  status: string;
  service: string;
  region: string;
  timestamp: string;
}

const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://app.fleetpulse.com.au";
const TELEMETRY_HOST =
  process.env.NEXT_PUBLIC_TELEMETRY_HOST?.trim() || "gps.fleetpulse.com.au";

const FAQS = [
  {
    q: "How do I pair a new GPS tracker?",
    a: "Open Pair Device (/pair-device) for the guided 5-step pairing wizard (IMEI, tracker model, SIM card, vehicle, and live verification), or use Device Onboarding (/onboarding) to assign an installer and download the QR setup card.",
  },
  {
    q: "Which TCP/UDP ports do hardware GPS devices use?",
    a: `Point devices to ${TELEMETRY_HOST}. Native listeners run on Teltonika TCP 5027, Concox/Jimi GT06 TCP 5023, JT/T 808 TCP 5015, and HTTP location ingestion on 5055. Bridge protocols cover Queclink GL200/GV75 (5004), H02 (5013), Ruptela (5046), and CalAmp LMU-3030 (UDP 5082).`,
  },
  {
    q: "How does Australian GST (10%) billing work?",
    a: "Every plan invoice (Starter A$49, Growth A$149, Business A$499, Enterprise A$1499) calculates 10% GST using tax code txcd_10103001 and provides server-generated PDF tax invoices plus safe in-page printing from /invoices.",
  },
  {
    q: "How do I enable Two-Factor Authentication (2FA)?",
    a: "Open Security & Privacy (/security), click Start 2FA Setup, scan the QR code with Google Authenticator or Authy, save your 8 backup codes, and verify the 6-digit code.",
  },
  {
    q: "Why does Fuel Economy show N/A on some vehicles?",
    a: "Fuel economy (km/L, L/100km) is never fabricated. When a vehicle lacks odometer delta or trip distance records, FleetPulse displays N/A honestly.",
  },
  {
    q: "How do I restart the interactive product tour?",
    a: "Click 'Take Tour Again' below to re-launch the guided 4-step setup tour (Vehicles, Pair Device, Geofences, Alerts) from your Dashboard.",
  },
];

function tourStorageKey(): string {
  if (typeof window === "undefined") return "fleetpulse_tour_completed_default";
  try {
    const raw = window.localStorage.getItem("fleetpulse_user");
    const parsed = raw ? (JSON.parse(raw) as { email?: string }) : null;
    return `fleetpulse_tour_completed_${parsed?.email ?? "default"}`;
  } catch {
    return "fleetpulse_tour_completed_default";
  }
}

export default function HelpCenterPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const healthRes = useApiResource<HealthRes>("/api/health");

  const filtered = FAQS.filter(
    (f) =>
      f.q.toLowerCase().includes(query.toLowerCase()) ||
      f.a.toLowerCase().includes(query.toLowerCase()),
  );

  const isHealthy = healthRes.data?.status === "ok";

  const restartTour = async () => {
    try {
      window.localStorage.removeItem(tourStorageKey());
    } catch {
      // ignore storage errors
    }
    try {
      await fetchWithAuthRetry("/api/onboarding/tour", DEFAULT_TENANT_ID, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 0, completed: false, skipped: false }),
      });
    } catch {
      // Continue locally if offline or unauthenticated
    }
    window.dispatchEvent(new Event("fleetpulse:start-tour"));
    router.push("/dashboard");
  };

  return (
    <AppShell
      title="Help Center & Support"
      subtitle="Searchable knowledge base, setup guides, 4-step tour & live API status"
    >
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Help & Support" },
        ]}
        title="FleetPulse Help Center"
        badge="Support"
        description="Find setup steps for GPS hardware, billing, compliance, and security, or open a support ticket."
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void restartTour()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:hover:bg-[#10213A]"
            >
              Take Tour Again
            </button>
            <Link
              href="/crm"
              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" /> Open Ticket
            </Link>
          </div>
        }
      />

      <ResourceStatusBanner resources={[healthRes]} title="Unable to verify API status" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fp-card p-5 text-xs">
          <Activity
            className={`h-5 w-5 ${isHealthy ? "text-[#22c55e]" : "text-amber-500"}`}
            aria-hidden="true"
          />
          <h3 className="mt-2 font-bold">
            System Status{isHealthy ? " — Operational" : ""}
          </h3>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            {isHealthy
              ? `FleetPulse API (${healthRes.data?.region ?? "ap-southeast-2"}) responding normally.`
              : "Check live API connectivity above. Public status page ready at "}
            {!isHealthy && (
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] dark:bg-[#10213A]">
                status.fleetpulse.com.au
              </code>
            )}
          </p>
          <a
            href={APP_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 font-semibold text-[#1D4ED8] dark:text-sky-400"
          >
            Open {APP_URL.replace(/^https?:\/\//, "")}{" "}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
        <div className="fp-card p-5 text-xs">
          <PlayCircle className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          <h3 className="mt-2 font-bold">Quickstart Walkthroughs</h3>
          <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
            <li>• 4-Step Setup Tour (Vehicles, Pair, Geofences, Alerts)</li>
            <li>• 5-Step GPS Tracker Pairing Wizard</li>
            <li>• Fuel Sensor Calibration &amp; Records Ledger</li>
          </ul>
        </div>
        <div className="fp-card p-5 text-xs">
          <BookOpen className="h-5 w-5 text-[#f59e0b]" aria-hidden="true" />
          <h3 className="mt-2 font-bold">Telemetry Host &amp; Chat</h3>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            Tracker host:{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] dark:bg-[#10213A]">
              {TELEMETRY_HOST}
            </code>
            . Optional Crisp / Tawk.to widget loads only when{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] dark:bg-[#10213A]">
              NEXT_PUBLIC_CHAT_WIDGET_ID
            </code>{" "}
            is configured.
          </p>
        </div>
      </div>

      <section className="fp-card space-y-4 p-5">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search FAQ (e.g. IMEI, GST, 2FA, port)..."
            aria-label="Search FAQ"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs dark:border-[#1E3354] dark:bg-[#10213A]"
          />
        </div>
        {filtered.length === 0 ? (
          <EmptyState
            title="No matching FAQ articles"
            description="Try a different keyword or open a support ticket with the FleetPulse team."
            actionLabel="Clear search"
            onAction={() => setQuery("")}
          />
        ) : (
          <div className="space-y-2.5">
            {filtered.map((f) => (
              <details
                key={f.q}
                className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-[#1E3354]"
              >
                <summary className="cursor-pointer font-bold text-slate-900 dark:text-white">
                  {f.q}
                </summary>
                <p className="mt-2 text-slate-600 dark:text-slate-300">{f.a}</p>
              </details>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
