import type { Metadata } from "next";
import { HardwareCatalog } from "@/components/HardwareCatalog";

export const metadata: Metadata = {
  title: "Supported Hardware",
  description:
    "Bring your own GPS trackers from Teltonika, Naturelink, Concox, and 2,000+ compatible models certified for Australian 4G networks.",
};

export default function HardwarePage() {
  return (
    <>
      <section className="w-full bg-[#0B1E3B] py-20 text-white lg:py-28">
        <div className="mx-auto w-full max-w-[1360px] px-5 sm:px-8">
          <h1 className="text-[clamp(2.2rem,5vw,4rem)] font-bold leading-[1.04] tracking-[-0.035em]">
            Supported GPS hardware
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-300">
            Bring your own devices or source Australian 4G Band 28 units. Filter by interface, form factor, and network readiness.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1360px] px-5 py-20 sm:px-8 lg:py-28">
        <HardwareCatalog />
      </section>
    </>
  );
}
