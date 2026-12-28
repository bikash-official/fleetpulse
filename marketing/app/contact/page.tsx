import type { Metadata } from "next";
import { ContactForm } from "@/components/ContactForm";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Speak with the FleetPulse team in Sydney about pilots, hardware recommendations, white-label deployments, or enterprise pricing.",
};

export default function ContactPage() {
  return (
    <>
      <section className="w-full bg-[#0B1E3B] py-20 text-white lg:py-28">
        <div className="mx-auto w-full max-w-[1360px] px-5 sm:px-8">
          <h1 className="text-[clamp(2.2rem,5vw,4rem)] font-bold leading-[1.04] tracking-[-0.035em]">
            Talk to FleetPulse
          </h1>
          <p className="mt-4 max-w-xl text-lg text-slate-300">
            Request a free pilot, ask which GPS tracker fits your vehicles, or discuss white-label partner plans.
          </p>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-[1360px] grid-cols-1 gap-12 px-5 py-20 lg:grid-cols-12 sm:px-8 lg:py-28">
        <div className="space-y-8 lg:col-span-5">
          <div>
            <h2 className="text-2xl font-bold text-[#0F172A]">Sydney Operations</h2>
            <p className="mt-2 text-base leading-relaxed text-[#334155]">
              Direct engineering-led onboarding for Australian fleets, regional operators, and telematics resellers.
            </p>
          </div>
          <div className="space-y-4 bg-[#EBF0F6] p-6 text-sm text-[#0F172A]">
            <div>
              <div className="font-semibold">Email</div>
              <a href="mailto:ops@fleetpulse.com.au" className="text-[#047857] underline underline-offset-4">
                ops@fleetpulse.com.au
              </a>
            </div>
            <div>
              <div className="font-semibold">Primary Hosting Region</div>
              <p className="text-[#334155]">Sydney, Australia (ap-southeast-2)</p>
            </div>
            <div>
              <div className="font-semibold">Support</div>
              <p className="text-[#334155]">24/7 operational support included on every plan.</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <ContactForm />
        </div>
      </section>
    </>
  );
}
