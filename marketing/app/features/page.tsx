import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Explore the 19-widget FleetPulse tracking workspace, NHVR E-Log compliance, EV BMS monitoring, and Australian fleet reporting.",
};

const WORKSPACE_WIDGETS = [
  "Live Status Strip",
  "Vehicle Identity",
  "Current Location",
  "Speed & Heading",
  "Ignition & Relay",
  "Driver Assignment",
  "Trip Timeline",
  "Fuel Level & Variance",
  "Engine & Work Hours",
  "External Battery Voltage",
  "GPS Signal & Satellites",
  "Door & E-Lock State",
  "Sensor Array Readings",
  "Cold-Chain Temperature",
  "EV Pack SOC & SOH",
  "Geofence Presence",
  "Alert History",
  "Share Live ETA Link",
  "Playback Trajectory",
];

const APP_LOGIN_URL = "https://app.fleetpulse.com.au/login";

export default function FeaturesPage() {
  return (
    <>
      <section className="w-full bg-[#0B1E3B] py-20 text-white lg:py-28">
        <div className="mx-auto w-full max-w-[1360px] px-5 sm:px-8">
          <div className="max-w-3xl">
            <h1 className="text-[clamp(2.2rem,5vw,4rem)] font-bold leading-[1.04] tracking-[-0.035em]">
              One workspace for every vehicle
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
              Monitor live maps, fuel analytics, NHVR fatigue compliance, and electric battery health without switching disconnected tools.
            </p>
          </div>
        </div>
      </section>

      {/* 19-Widget Tracking Workspace */}
      <section className="mx-auto w-full max-w-[1360px] px-5 py-20 sm:px-8 lg:py-28">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="text-3xl font-bold tracking-tight text-[#0F172A]">
              19-widget tracking workspace
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#334155]">
              A three-pane command screen built for dispatchers: collapsible fleet tree on the left, live clustered map in the center, and a configurable 19-widget detail rail on the right. Customer teams can switch to simplified view anytime.
            </p>
            <div className="mt-6">
              <a
                href={APP_LOGIN_URL}
                className="inline-block bg-[#047857] px-6 py-3 text-sm font-semibold text-white hover:bg-[#059669]"
              >
                Open Live Workspace
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {WORKSPACE_WIDGETS.map((name) => (
                <div
                  key={name}
                  className="bg-white px-4 py-3 text-sm font-medium text-[#0F172A]"
                >
                  {name}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Clean Screenshot Placeholder Frame (data-ui honest preview) */}
        <div className="mt-16 bg-[#EBF0F6] p-8 sm:p-12">
          <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
            <div>
              <h3 className="text-xl font-bold text-[#0F172A]">
                Dashboard screenshot placeholder
              </h3>
              <p className="mt-1 text-sm text-[#334155]">
                Replace with sanitized production capture from Sydney operations before public launch (no customer PII).
              </p>
            </div>
            <span className="bg-[#0B1E3B] px-3 py-1 text-xs font-medium text-white">
              16:9 Workspace Slot
            </span>
          </div>
          <div
            data-ui="workspace-placeholder"
            className="mt-6 flex aspect-[16/9] w-full items-center justify-center bg-[#0B1E3B] text-center text-white"
          >
            <div className="px-6">
              <div className="text-2xl font-bold tracking-tight sm:text-3xl">
                FleetPulse Command Dashboard
              </div>
              <p className="mt-2 text-sm text-slate-300">
                Fleet availability · Live map · 16 telemetry charts · Alerts &amp; CRM triage
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Australian Compliance & EV Intelligence */}
      <section className="w-full bg-white py-20 lg:py-28">
        <div className="mx-auto grid w-full max-w-[1360px] grid-cols-1 gap-10 px-5 md:grid-cols-3 sm:px-8">
          <div className="bg-[#F5F7FA] p-8">
            <h2 className="text-2xl font-bold text-[#0F172A]">NHVR E-Log compliance</h2>
            <p className="mt-3 text-base leading-relaxed text-[#334155]">
              Track heavy-vehicle fatigue rules (12h drive, 14h work, 8h continuous rest), rolling 24h/7d/28d cycles, violation alerts, supervisor unlock approvals, and HVNL Schedule 4 DVIR inspections.
            </p>
          </div>
          <div className="bg-[#0B1E3B] p-8 text-white">
            <h2 className="text-2xl font-bold">EV BMS telemetry</h2>
            <p className="mt-3 text-base leading-relaxed text-slate-300">
              Monitor electric pack voltage, current draw, SOC/SOH, cell voltage delta, charging status, and multi-probe thermal sensor arrays alongside diesel fleets in one view.
            </p>
          </div>
          <div className="bg-[#F5F7FA] p-8">
            <h2 className="text-2xl font-bold text-[#0F172A]">Built for Australia</h2>
            <p className="mt-3 text-base leading-relaxed text-[#334155]">
              Primary hosting in AWS Sydney (ap-southeast-2), ABN mod-89 validation, 10% GST tax invoices, Privacy Act 1988 consent capture, and Band 28 4G hardware guidance.
            </p>
          </div>
        </div>

        <div className="mx-auto mt-14 flex w-full max-w-[1360px] flex-wrap items-center justify-between gap-4 px-5 sm:px-8">
          <p className="text-base text-[#334155]">
            Want to review exact hardware compatibility or custom reporting?
          </p>
          <div className="flex gap-3">
            <Link href="/hardware" className="bg-[#EBF0F6] px-5 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-[#DCE4EE]">
              Supported Hardware
            </Link>
            <Link href="/pricing" className="bg-[#047857] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#059669]">
              View Pricing
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
