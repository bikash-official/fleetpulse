"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Activity, BookOpen, ExternalLink, LifeBuoy, PlayCircle, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";

const FAQS = [
  { q: "How do I onboard a new Teltonika FMB920 tracker?", a: "Open Device Onboarding (/onboarding), select Teltonika FMB920, enter the 15-digit IMEI, bind your 1NCE/Telstra IoT SIM, download the QR Installation Card PDF, and schedule an installer on the Kanban board." },
  { q: "Which TCP/UDP ports do hardware GPS devices use?", a: "Teltonika uses TCP 5027, Concox/Jimi GT06/JM-LL01 uses TCP 5023, JT/T 808 uses TCP 5015, Queclink GL200/GV75 uses 5004, CalAmp LMU-3030 uses UDP 5082 (H02 uses 5013), Ruptela uses TCP 5046, and smartphone/HTTP location uses 5055." },
  { q: "How does Australian GST (10%) billing work?", a: "Every plan invoice (Starter A$49, Growth A$149, Business A$499, Enterprise A$1499) calculates 10% GST using tax code txcd_10103001 and provides downloadable PDF tax invoices from /invoices." },
  { q: "How do I enable Two-Factor Authentication (2FA)?", a: "Open Security & Privacy (/security), click Start 2FA Setup, scan the QR code with Google Authenticator or Authy, save your 8 backup codes, and verify the 6-digit code." },
  { q: "Why does Fuel Economy show N/A on some vehicles?", a: "Fuel economy (km/L, L/100km) is never fabricated. When a vehicle lacks odometer delta or trip distance records, FleetPulse displays N/A honestly." },
  { q: "How do I restart the interactive product tour?", a: "Click 'Take Tour Again' below to re-launch the guided 5-step onboarding wizard from your Dashboard." },
];

export default function HelpCenterPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const filtered = FAQS.filter(
    (f) => f.q.toLowerCase().includes(query.toLowerCase()) || f.a.toLowerCase().includes(query.toLowerCase()),
  );

  const restartTour = () => {
    try {
      window.localStorage.removeItem("fleetpulse_tour_dismissed");
    } catch {
      // ignore storage errors
    }
    router.push("/dashboard?tour=1");
  };

  return (
    <AppShell title="Help Center & Support" subtitle="Searchable knowledge base, onboarding guides, video walkthroughs & system status">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Help & Support" }]}
        title="FleetPulse Help Center"
        badge="Phase 9"
        description="Find setup steps for GPS hardware, billing, compliance, and security, or open a support ticket."
        actions={
          <div className="flex gap-2">
            <button type="button" onClick={restartTour} className="rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer">Take Tour Again</button>
            <Link href="/crm" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white"><LifeBuoy className="h-3.5 w-3.5" /> Open Ticket</Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fp-card p-5 text-xs">
          <Activity className="h-5 w-5 text-[#22c55e]" />
          <h3 className="mt-2 font-bold">System Status</h3>
          <p className="mt-1 text-slate-500">API, Dashboard &amp; Mobile App operational status page (`status.fleetpulse.com.au` ready for Statuspage.io free tier).</p>
          <a href="https://fleetpulse-khaki-omega.vercel.app" target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-[#1D4ED8]">Check Live App <ExternalLink className="h-3 w-3" /></a>
        </div>
        <div className="fp-card p-5 text-xs">
          <PlayCircle className="h-5 w-5 text-[#1D4ED8]" />
          <h3 className="mt-2 font-bold">Quickstart Walkthroughs</h3>
          <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
            <li>• Onboarding Your First GPS Tracker</li>
            <li>• Live Sydney Map &amp; Geofences</li>
            <li>• Fuel Sensor Calibration &amp; Audits</li>
          </ul>
        </div>
        <div className="fp-card p-5 text-xs">
          <BookOpen className="h-5 w-5 text-[#f59e0b]" />
          <h3 className="mt-2 font-bold">Live Chat Widget</h3>
          <p className="mt-1 text-slate-500">Ready for Crisp / Tawk.to free-tier script via <code>NEXT_PUBLIC_CHAT_WIDGET_ID</code> — zero unapproved third-party trackers loaded by default.</p>
        </div>
      </div>

      <section className="fp-card space-y-4 p-5">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search FAQ (e.g. IMEI, GST, 2FA, port)..." className="w-full rounded-lg border py-2 pl-9 pr-3 text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />
        </div>
        <div className="space-y-2.5">
          {filtered.map((f) => (
            <details key={f.q} className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-[#1E3354]">
              <summary className="cursor-pointer font-bold text-slate-900 dark:text-white">{f.q}</summary>
              <p className="mt-2 text-slate-600 dark:text-slate-300">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
