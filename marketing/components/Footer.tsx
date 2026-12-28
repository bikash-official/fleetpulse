import Link from "next/link";

const APP_LOGIN_URL = "https://app.fleetpulse.com.au/login";

export function Footer() {
  return (
    <footer className="w-full bg-[#071427] text-slate-200">
      <div className="mx-auto w-full max-w-[1360px] px-5 pb-10 pt-20 sm:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="max-w-sm text-base leading-relaxed text-slate-300">
              Multi-tenant GPS fleet tracking, fuel monitoring, and compliance software engineered for Australian transport operations. Hosted in Sydney (ap-southeast-2).
            </p>
            <div className="mt-6">
              <a
                href={APP_LOGIN_URL}
                className="inline-block bg-[#047857] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#059669]"
              >
                Start Free Pilot
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h2 className="text-sm font-semibold text-white">Product</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
                <li><Link href="/features" className="hover:text-white">Features</Link></li>
                <li><Link href="/pricing" className="hover:text-white">Pricing</Link></li>
                <li><Link href="/hardware" className="hover:text-white">Hardware</Link></li>
                <li><a href={APP_LOGIN_URL} className="hover:text-white">Customer Login</a></li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-white">Company</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
                <li><Link href="/contact" className="hover:text-white">Contact</Link></li>
                <li><a href="mailto:ops@fleetpulse.com.au" className="hover:text-white">ops@fleetpulse.com.au</a></li>
                <li><span className="text-slate-400">Sydney, Australia</span></li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-white">Legal</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
                <li><Link href="/privacy" className="hover:text-white">Privacy Policy</Link></li>
                <li><Link href="/terms" className="hover:text-white">Terms of Service</Link></li>
              </ul>
            </div>
          </div>
        </div>

        {/* Designed full-width brand close */}
        <div className="mt-16 flex flex-col items-start justify-between gap-4 pt-8 md:flex-row md:items-end">
          <div
            aria-hidden="true"
            className="text-[clamp(2.5rem,9vw,6.5rem)] font-bold leading-none tracking-[-0.04em] text-[#5274A3] select-none"
          >
            FleetPulse
          </div>
          <p className="text-sm text-slate-400">
            © 2026 FleetPulse. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
