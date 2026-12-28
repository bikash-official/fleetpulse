"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

interface HardwareItem {
  id: string;
  brand: string;
  model: string;
  summary: string;
  category: "ALL" | "BAND28" | "CANBUS" | "COMPACT";
  specs: string[];
  image: string | null;
  note: string;
}

const CATALOG: HardwareItem[] = [
  {
    id: "fmc130",
    brand: "Teltonika",
    model: "FMC130",
    summary: "Compact 4G LTE Cat-1 fleet tracker with CAN adapter support and flexible digital/analog inputs.",
    category: "BAND28",
    specs: ["4G LTE Cat-1 (ME3 / MCIB0 Band 28 SKUs)", "Bluetooth LE sensors", "Ignition & immobilizer relay ready", "Dual-stack APN recommended"],
    image: "/images/hw-fmc130.jpg",
    note: "Verify exact Band 28 order code (ME3 or MCIB0) for Australian networks.",
  },
  {
    id: "nl01",
    brand: "Naturelink",
    model: "NL01",
    summary: "Heavy-duty telematics terminal engineered for advanced fuel, RS485/CANBUS, camera, and audio telemetry.",
    category: "CANBUS",
    specs: ["2× RS232 serial ports", "RS485 / CANBUS interface", "External GNSS antenna", "3.5mm audio & camera ready"],
    image: "/images/hw-nl01.jpg",
    note: "Global Band 28 SKU. Confirm bench protocol capture before large rollouts.",
  },
  {
    id: "nl02",
    brand: "Naturelink",
    model: "NL02",
    summary: "Streamlined low-profile GPS tracker with internal GNSS antenna for standard commercial vehicles and vans.",
    category: "COMPACT",
    specs: ["1× RS232 port", "Internal GNSS antenna", "Ignition & relay outputs", "Compact concealed enclosure"],
    image: "/images/hw-nl02.jpg",
    note: "No camera, audio, or CANBUS ports. Confirm bench protocol capture before rollout.",
  },
  {
    id: "ftm927",
    brand: "Teltonika",
    model: "FTM927",
    summary: "Modern Cat-M1 / NB2 tracker with dead reckoning and BLE 5.4 for Australian IoT networks.",
    category: "BAND28",
    specs: ["LTE Cat-M1 / NB2 (Band 28)", "Dead reckoning positioning", "BLE 5.4 LE peripherals", "RCM certified platform"],
    image: null,
    note: "Confirm Australian distributor stock and exact SKU prior to pilot order.",
  },
  {
    id: "fmm920",
    brand: "Teltonika",
    model: "FMM920",
    summary: "Ultra-compact 4G LPWA direct successor to legacy 2G trackers for light fleets and trailers.",
    category: "COMPACT",
    specs: ["LTE Cat-M1 / NB-IoT (Band 28)", "Slim dash installation", "Crash & harsh driving events", "Low standby draw"],
    image: null,
    note: "Recommended replacement where older 2G hardware is being retired.",
  },
  {
    id: "jm-ll01",
    brand: "Concox / Jimi IoT",
    model: "JM-LL01",
    summary: "Weather-sealed magnetic battery asset tracker designed for unpowered trailers, containers, and plant.",
    category: "BAND28",
    specs: ["10,000 mAh rechargeable battery", "Sleeping asset heartbeat mode", "IP65 magnetic mount", "4G Cat-M1 / NB2 (Band 28)"],
    image: null,
    note: "Ideal for non-wired assets requiring multi-month reporting intervals.",
  },
];

const FILTERS: Array<{ id: HardwareItem["category"]; label: string }> = [
  { id: "ALL", label: "All devices" },
  { id: "BAND28", label: "AU Band 28" },
  { id: "CANBUS", label: "RS232 / CANBUS" },
  { id: "COMPACT", label: "Compact" },
];

export function HardwareCatalog() {
  const [filter, setFilter] = useState<HardwareItem["category"]>("ALL");
  const visible = filter === "ALL" ? CATALOG : CATALOG.filter((d) => d.category === filter);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`cursor-pointer px-4 py-2 text-sm font-medium transition-colors ${
              filter === f.id
                ? "bg-[#0B1E3B] text-white"
                : "bg-[#EBF0F6] text-[#0F172A] hover:bg-[#DCE4EE]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
        {visible.map((item) => (
          <article key={item.id} className="flex flex-col bg-white">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0F1E35]">
              {item.image ? (
                <Image
                  src={item.image}
                  alt={`${item.brand} ${item.model} GPS tracking unit`}
                  fill
                  sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col justify-end p-6 text-white">
                  <span className="text-sm text-slate-300">{item.brand}</span>
                  <span className="text-3xl font-bold tracking-tight">{item.model}</span>
                </div>
              )}
            </div>

            <div className="flex flex-1 flex-col p-6">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xl font-bold text-[#0F172A]">
                  {item.brand} {item.model}
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#334155]">{item.summary}</p>
              <ul className="mt-4 space-y-1.5 text-sm text-[#0F172A]">
                {item.specs.map((s) => (
                  <li key={s} className="flex items-start gap-2">
                    <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 bg-[#047857]" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 pt-4 text-xs leading-relaxed text-[#475569]">{item.note}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-14 bg-[#0B1E3B] p-8 text-white sm:flex sm:items-center sm:justify-between sm:gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Not sure what to buy?
          </h2>
          <p className="mt-1 text-base text-slate-300">
            Contact us for a recommendation tailored to your vehicles, Australian carrier coverage, and sensor needs.
          </p>
        </div>
        <Link
          href="/contact"
          className="mt-5 inline-block shrink-0 bg-[#047857] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#059669] sm:mt-0"
        >
          Talk to Hardware Team
        </Link>
      </div>
    </div>
  );
}
