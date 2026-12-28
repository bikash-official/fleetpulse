import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { FleetEstimator } from "@/components/FleetEstimator";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Transparent AUD pricing for Starter, Business, and Enterprise fleets. All plans include 24/7 support and free onboarding.",
};

const APP_LOGIN_URL = "https://app.fleetpulse.com.au/login";

const TIERS = [
  {
    name: "Starter",
    limit: "Up to 10 vehicles",
    price: "A$19",
    unit: "per vehicle / month ex GST",
    highlight: false,
    cta: "Start Free Pilot",
    href: APP_LOGIN_URL,
    features: [
      "Live GPS map & trip playback",
      "Geofence & speeding alerts",
      "Standard fuel & distance reports",
      "Guided tracker pairing & setup cards",
      "Installable mobile & desktop PWA",
    ],
  },
  {
    name: "Business",
    limit: "Up to 100 vehicles",
    price: "A$29",
    unit: "per vehicle / month ex GST",
    highlight: true,
    cta: "Start Free Pilot",
    href: APP_LOGIN_URL,
    features: [
      "Everything in Starter",
      "NHVR E-Log & HVNL DVIR workflows",
      "EV BMS battery & thermal monitoring",
      "17 report categories & scheduled PDF/XLSX",
      "Fuel card reconciliation & work orders",
    ],
  },
  {
    name: "Enterprise",
    limit: "Unlimited + White-label",
    price: "Custom AUD",
    unit: "volume pricing ex GST",
    highlight: false,
    cta: "Contact Sales",
    href: "/contact",
    features: [
      "Everything in Business",
      "White-label branding, domain & PWA",
      "Multi-tier reseller & partner hierarchy",
      "SSO, API keys & dedicated webhooks",
      "Dedicated Sydney onboarding engineer",
    ],
  },
];

export default function PricingPage() {
  return (
    <>
      <section className="w-full bg-[#0B1E3B] py-20 text-white lg:py-28">
        <div className="mx-auto w-full max-w-[1360px] px-5 sm:px-8">
          <h1 className="text-[clamp(2.2rem,5vw,4rem)] font-bold leading-[1.04] tracking-[-0.035em]">
            Simple AUD pricing
          </h1>
          <p className="mt-4 max-w-xl text-lg text-slate-300">
            All plans include 24/7 Support and Free Onboarding. Billing issued in AUD with 10% GST tax invoices.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1360px] px-5 py-20 sm:px-8 lg:py-28">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {TIERS.map((tier) => (
            <div
              key={tier.name}
              className={`flex flex-col p-8 ${
                tier.highlight ? "bg-[#0B1E3B] text-white" : "bg-white text-[#0F172A]"
              }`}
            >
              <div
                className={`text-sm font-medium ${
                  tier.highlight ? "text-[#34D399]" : "text-[#047857]"
                }`}
              >
                {tier.limit}
              </div>
              <h2 className="mt-2 text-2xl font-bold">{tier.name}</h2>
              <div className="mt-5 text-4xl font-bold tabular-nums">{tier.price}</div>
              <div
                className={`mt-1 text-sm ${
                  tier.highlight ? "text-slate-300" : "text-[#475569]"
                }`}
              >
                {tier.unit}
              </div>

              <ul className="mt-8 flex-1 space-y-3 text-sm">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <Check
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        tier.highlight ? "text-[#34D399]" : "text-[#047857]"
                      }`}
                      aria-hidden="true"
                    />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              {tier.href.startsWith("http") ? (
                <a
                  href={tier.href}
                  className="mt-8 block w-full bg-[#047857] py-3 text-center text-sm font-semibold text-white hover:bg-[#059669]"
                >
                  {tier.cta}
                </a>
              ) : (
                <Link
                  href={tier.href}
                  className="mt-8 block w-full bg-[#0B1E3B] py-3 text-center text-sm font-semibold text-white hover:bg-[#112647]"
                >
                  {tier.cta}
                </Link>
              )}
            </div>
          ))}
        </div>

        <p className="mt-10 text-center text-base font-medium text-[#0F172A]">
          All plans include 24/7 Support and Free Onboarding.
        </p>

        <div className="mt-16">
          <FleetEstimator />
        </div>
      </section>
    </>
  );
}
