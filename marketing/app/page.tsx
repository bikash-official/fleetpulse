import Image from "next/image";
import Link from "next/link";
import { Fuel, MapPin, ShieldCheck, Wrench, Radar } from "lucide-react";
import { FleetEstimator } from "@/components/FleetEstimator";

const APP_LOGIN_URL = "https://app.fleetpulse.com.au/login";

const FEATURES = [
  {
    title: "Live Tracking",
    body: "Sub-minute position updates, clustered fleet maps, ignition state, trip playback, and live shareable ETA links for customers and dispatch.",
    tone: "bg-white",
    icon: MapPin,
    iconColor: "text-blue-500",
  },
  {
    title: "Fuel Monitoring",
    body: "Track tank fills, consumption trends, sensor calibration curves, and fuel-card variances across every depot and corridor.",
    tone: "bg-[#EBF0F6]",
    icon: Fuel,
    iconColor: "text-emerald-600",
  },
  {
    title: "Driver Behavior",
    body: "Score harsh braking, speeding, and idling events with NHVR fatigue rule checks and pre-trip DVIR inspections.",
    tone: "bg-[#EBF0F6]",
    icon: ShieldCheck,
    iconColor: "text-red-500",
  },
  {
    title: "Geofencing",
    body: "Draw polygon hubs, ports, and yards. Receive instant entry, exit, and dwell alerts without waiting for end-of-day reports.",
    tone: "bg-white",
    icon: Radar,
    iconColor: "text-indigo-500",
  },
  {
    title: "Maintenance",
    body: "Schedule preventative services, track odometer intervals, log workshop work orders, and catch faulty tracker hardware early.",
    tone: "bg-white",
    icon: Wrench,
    iconColor: "text-amber-600",
  },
];

const SHOWCASE_HARDWARE = [
  {
    name: "Teltonika FMC130",
    tagline: "4G LTE Cat-1 fleet workhorse with CANBUS and BLE sensor expansion.",
    image: "/images/hw-fmc130.jpg",
    alt: "Compact matte-black 4G vehicle GPS tracking unit on dark navy slate surface",
  },
  {
    name: "Naturelink NL01",
    tagline: "Heavy-duty dual serial, RS485/CANBUS, external GNSS, audio, and camera ready.",
    image: "/images/hw-nl01.jpg",
    alt: "Dual-antenna industrial fleet telematics unit with harness ports",
  },
  {
    name: "Naturelink NL02",
    tagline: "Low-profile internal-antenna tracker for concealed light-fleet installation.",
    image: "/images/hw-nl02.jpg",
    alt: "Slim sealed matte-black vehicle GPS tracking enclosure on cool grey surface",
  },
];

export default function HomePage() {
  return (
    <>
      {/* Hero — full-bleed photo with neutral dark scrim, crisp 2-line H1, single primary CTA */}
      <section className="relative flex min-h-[78vh] w-full items-center overflow-hidden bg-[#071427] text-white">
        <Image
          src="/images/hero-highway.jpg"
          alt="Commercial white freight trucks travelling on an Australian highway at dusk"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#071427]/72"
        />
        <div className="relative z-10 mx-auto w-full max-w-[1360px] px-5 py-24 sm:px-8 lg:py-32">
          <div className="fp-rise max-w-3xl">
            <h1 className="text-[clamp(2.05rem,5.4vw,4.6rem)] font-bold leading-[1.03] tracking-[-0.035em] text-white">
              Enterprise GPS Fleet<br />Tracking for Australia
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-200 sm:text-xl">
              Real-time vehicle visibility, fuel intelligence, NHVR compliance, and EV battery telemetry hosted in Sydney.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <a
                href={APP_LOGIN_URL}
                className="bg-[#047857] px-7 py-3.5 text-base font-semibold text-white transition-colors hover:bg-[#059669]"
              >
                Start Free Pilot
              </a>
              <Link
                href="/features"
                className="px-4 py-3.5 text-base font-medium text-white underline underline-offset-8 hover:text-[#34D399]"
              >
                Explore the platform
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Trust Banner */}
      <section className="w-full bg-[#0B1E3B] text-white">
        <div className="mx-auto flex w-full max-w-[1360px] flex-col items-start justify-between gap-4 px-5 py-7 sm:flex-row sm:items-center sm:px-8">
          <p className="text-base font-medium text-slate-100">
            Supporting Teltonika, Naturelink, Concox &amp; 2,000+ Devices.
          </p>
          <p className="text-sm text-[#34D399] tabular-nums">
            Sydney AU residency · 10% GST billing · Multi-tenant
          </p>
        </div>
      </section>

      {/* Features — Asymmetric editorial split (no generic 3x2 icon card row) */}
      <section className="mx-auto w-full max-w-[1360px] px-5 py-24 sm:px-8 lg:py-32">
        <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="text-[clamp(2rem,4vw,3.25rem)] font-bold leading-[1.06] tracking-[-0.03em] text-[#0F172A]">
              Built for daily fleet dispatch
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-base leading-relaxed text-[#334155]">
              Move from live map status to fuel variance, driver fatigue logs, and scheduled maintenance inside one unified Australian command platform.
            </p>
          </div>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-12">
          <div className={`group ${FEATURES[0].tone} p-8 lg:col-span-7`}>
            <div className="flex items-center gap-3">
              <MapPin className={`h-6 w-6 shrink-0 ${FEATURES[0].iconColor} transition-transform duration-150 group-hover:scale-105`} aria-hidden="true" />
              <h3 className="text-2xl font-bold text-[#0F172A]">{FEATURES[0].title}</h3>
            </div>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-[#334155]">{FEATURES[0].body}</p>
          </div>
          <div className={`group ${FEATURES[1].tone} p-8 lg:col-span-5`}>
            <div className="flex items-center gap-3">
              <Fuel className={`h-6 w-6 shrink-0 ${FEATURES[1].iconColor} transition-transform duration-150 group-hover:scale-105`} aria-hidden="true" />
              <h3 className="text-2xl font-bold text-[#0F172A]">{FEATURES[1].title}</h3>
            </div>
            <p className="mt-3 text-base leading-relaxed text-[#334155]">{FEATURES[1].body}</p>
          </div>
          <div className={`group ${FEATURES[2].tone} p-8 lg:col-span-4`}>
            <div className="flex items-center gap-3">
              <ShieldCheck className={`h-6 w-6 shrink-0 ${FEATURES[2].iconColor} transition-transform duration-150 group-hover:scale-105`} aria-hidden="true" />
              <h3 className="text-2xl font-bold text-[#0F172A]">{FEATURES[2].title}</h3>
            </div>
            <p className="mt-3 text-base leading-relaxed text-[#334155]">{FEATURES[2].body}</p>
          </div>
          <div className={`group ${FEATURES[3].tone} p-8 lg:col-span-4`}>
            <div className="flex items-center gap-3">
              <Radar className={`h-6 w-6 shrink-0 ${FEATURES[3].iconColor} transition-transform duration-150 group-hover:scale-105`} aria-hidden="true" />
              <h3 className="text-2xl font-bold text-[#0F172A]">{FEATURES[3].title}</h3>
            </div>
            <p className="mt-3 text-base leading-relaxed text-[#334155]">{FEATURES[3].body}</p>
          </div>
          <div className={`group ${FEATURES[4].tone} p-8 lg:col-span-4`}>
            <div className="flex items-center gap-3">
              <Wrench className={`h-6 w-6 shrink-0 ${FEATURES[4].iconColor} transition-transform duration-150 group-hover:scale-105`} aria-hidden="true" />
              <h3 className="text-2xl font-bold text-[#0F172A]">{FEATURES[4].title}</h3>
            </div>
            <p className="mt-3 text-base leading-relaxed text-[#334155]">{FEATURES[4].body}</p>
          </div>
        </div>
      </section>

      {/* Hardware — Bring Your Own Device (full dark navy chapter) */}
      <section className="w-full bg-[#0B1E3B] py-24 text-white lg:py-32">
        <div className="mx-auto w-full max-w-[1360px] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <h2 className="text-[clamp(2rem,4vw,3.25rem)] font-bold leading-[1.06] tracking-[-0.03em]">
                Bring your own hardware
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-300">
                Keep existing GPS trackers or deploy certified Australian 4G Band 28 units. Pair IMEIs in minutes with printable installer setup cards.
              </p>
            </div>
            <Link
              href="/hardware"
              className="shrink-0 bg-[#112647] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#193561]"
            >
              View full catalog
            </Link>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-8 md:grid-cols-3">
            {SHOWCASE_HARDWARE.map((unit) => (
              <div key={unit.name} className="bg-[#112647]">
                <div className="relative aspect-[4/3] w-full overflow-hidden">
                  <Image
                    src={unit.image}
                    alt={unit.alt}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover"
                  />
                </div>
                <div className="p-6">
                  <h3 className="text-xl font-bold text-white">{unit.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{unit.tagline}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Fleet Size / AUD Estimator */}
      <section className="mx-auto w-full max-w-[1360px] px-5 py-24 sm:px-8 lg:py-32">
        <FleetEstimator />
      </section>

      {/* Operator Fit Band (honest generic placeholders — zero fake testimonials) */}
      <section className="w-full bg-[#EBF0F6] py-20">
        <div className="mx-auto w-full max-w-[1360px] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
            <div>
              <h3 className="text-lg font-bold text-[#0F172A]">Leading Transport Co.</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#334155]">
                Interstate linehaul and metro rigid fleets tracking live availability, NHVR driver hours, and depot turnarounds.
              </p>
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#0F172A]">Cold-Chain Logistics Group</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#334155]">
                Multi-probe temperature visibility, door events, and instant geofence notifications across ports and hubs.
              </p>
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#0F172A]">Regional Civil &amp; EV Fleet</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#334155]">
                Mixed diesel and electric fleets monitoring EV battery health, service intervals, and pre-trip inspections.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="w-full bg-[#0B1E3B] py-24 text-white">
        <div className="mx-auto flex w-full max-w-[1360px] flex-col items-start justify-between gap-8 px-5 md:flex-row md:items-center sm:px-8">
          <div className="max-w-2xl">
            <h2 className="text-[clamp(2rem,3.8vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em]">
              Ready to run a free Australian pilot?
            </h2>
            <p className="mt-3 text-base text-slate-300">
              All plans include 24/7 support, free onboarding, and no lock-in hardware bundles.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={APP_LOGIN_URL}
              className="bg-[#047857] px-7 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#059669]"
            >
              Start Free Pilot
            </a>
            <Link
              href="/contact"
              className="bg-[#112647] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#193561]"
            >
              Contact Sales
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
