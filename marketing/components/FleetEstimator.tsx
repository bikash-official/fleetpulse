"use client";

import { useState } from "react";

const APP_LOGIN_URL = "https://app.fleetpulse.com.au/login";

export function FleetEstimator() {
  const [vehicles, setVehicles] = useState(25);

  const tier =
    vehicles <= 10
      ? { name: "Starter", rate: 19, note: "Up to 10 vehicles · Core tracking, fuel & alerts" }
      : vehicles <= 100
        ? { name: "Business", rate: 29, note: "Up to 100 vehicles · NHVR E-Log, BMS & scheduled reports" }
        : { name: "Enterprise", rate: 0, note: "Unlimited vehicles · Dedicated white-label & partner tools" };

  const exGst = tier.rate > 0 ? vehicles * tier.rate : 0;
  const incGst = exGst * 1.1;

  return (
    <div className="bg-[#0B1E3B] p-8 text-white sm:p-10">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h3 className="text-2xl font-semibold tracking-tight text-white">
            Estimate your monthly fleet plan
          </h3>
          <p className="mt-2 text-base text-slate-300">
            Slide to match your current vehicle count. All plans include 24/7 support and free onboarding.
          </p>

          <div className="mt-7">
            <div className="flex items-baseline justify-between">
              <label htmlFor="fleet-size-range" className="text-sm font-medium text-slate-200">
                Active vehicles
              </label>
              <span className="text-3xl font-bold tabular-nums text-[#34D399]">
                {vehicles >= 150 ? "150+" : vehicles}
              </span>
            </div>
            <input
              id="fleet-size-range"
              type="range"
              min={1}
              max={150}
              value={vehicles}
              onChange={(e) => setVehicles(Number(e.target.value))}
              className="mt-3 h-2 w-full cursor-pointer accent-[#10B981]"
            />
            <div className="mt-1.5 flex justify-between text-xs text-slate-400 tabular-nums">
              <span>1 vehicle</span>
              <span>10 (Starter)</span>
              <span>100 (Business)</span>
              <span>150+ (Enterprise)</span>
            </div>
          </div>
        </div>

        <div className="bg-[#112647] p-6 lg:col-span-5">
          <div className="text-sm font-medium text-[#34D399]">Recommended tier</div>
          <div className="mt-1 text-2xl font-bold text-white">{tier.name}</div>
          <p className="mt-1 text-sm text-slate-300">{tier.note}</p>

          <div className="mt-5">
            {tier.rate > 0 ? (
              <>
                <div className="text-4xl font-bold tabular-nums text-white">
                  A${exGst.toLocaleString()}
                  <span className="text-base font-normal text-slate-300"> / mo ex GST</span>
                </div>
                <div className="mt-1 text-sm tabular-nums text-slate-300">
                  A${incGst.toFixed(2)} inc. 10% GST · A${tier.rate}/vehicle
                </div>
              </>
            ) : (
              <>
                <div className="text-4xl font-bold text-white">Custom AUD</div>
                <div className="mt-1 text-sm text-slate-300">
                  Volume discounts + white-label domain &amp; mobile app
                </div>
              </>
            )}
          </div>

          <a
            href={APP_LOGIN_URL}
            className="mt-6 block w-full bg-[#047857] py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-[#059669]"
          >
            {tier.rate > 0 ? "Start Free Pilot" : "Request Enterprise Quote"}
          </a>
        </div>
      </div>
    </div>
  );
}
