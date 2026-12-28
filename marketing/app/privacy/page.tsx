import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "FleetPulse privacy practices and Australian Privacy Act 1988 alignment.",
};

export default function PrivacyPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8 lg:py-28">
      <h1 className="text-4xl font-bold tracking-tight text-[#0F172A]">Privacy Policy</h1>
      <p className="mt-4 text-base leading-relaxed text-[#334155]">
        FleetPulse processes fleet telemetry, vehicle diagnostics, and account contact details strictly to operate the requested multi-tenant SaaS workspace.
      </p>
      <div className="mt-8 space-y-6 text-base leading-relaxed text-[#334155]">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Australian Data Residency</h2>
          <p className="mt-2">
            Australian tenant data is configured for primary hosting in Sydney (ap-southeast-2) with strict tenant-scoped access controls.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Driver Consent &amp; Inquiries</h2>
          <p className="mt-2">
            Optional carrier-based location checks and driver telemetry are subject to tenant-managed consent records under the Australian Privacy Act 1988. For privacy requests, contact{" "}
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
