import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "FleetPulse commercial terms for multi-tenant fleet management subscriptions.",
};

export default function TermsPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8 lg:py-28">
      <h1 className="text-4xl font-bold tracking-tight text-[#0F172A]">Terms of Service</h1>
      <p className="mt-4 text-base leading-relaxed text-[#334155]">
        Access to the FleetPulse SaaS platform (app.fleetpulse.com.au) is governed by your active subscription order, applicable Australian consumer and commercial law, and acceptable-use policies.
      </p>
      <div className="mt-8 space-y-6 text-base leading-relaxed text-[#334155]">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Subscriptions &amp; Billing</h2>
          <p className="mt-2">
            Australian plans are invoiced in AUD with 10% GST where applicable. Enterprise white-label agreements are governed by a separate written order form.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Contact</h2>
          <p className="mt-2">
            Questions about these terms may be sent to{" "}
            <a href="mailto:ops@fleetpulse.com.au" className="text-[#047857] underline">
              ops@fleetpulse.com.au
            </a>
            .
          </p>
        </div>
      </div>
    </section>
  );
}
