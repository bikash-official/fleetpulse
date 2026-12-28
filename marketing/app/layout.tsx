import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0B1E3B",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://www.fleetpulse.com.au"),
  title: {
    default: "FleetPulse | Enterprise GPS Fleet Tracking Australia",
    template: "%s | FleetPulse",
  },
  description:
    "Real-time GPS tracking, fuel monitoring, and fleet management for Australian transport companies. Supports Teltonika, Naturelink, and 2000+ devices.",
  openGraph: {
    title: "FleetPulse | Enterprise GPS Fleet Tracking Australia",
    description:
      "Real-time GPS tracking, fuel monitoring, and fleet management for Australian transport companies. Supports Teltonika, Naturelink, and 2000+ devices.",
    url: "https://www.fleetpulse.com.au",
    siteName: "FleetPulse",
    locale: "en_AU",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "FleetPulse | Enterprise GPS Fleet Tracking Australia",
    description:
      "Real-time GPS tracking, fuel monitoring, and NHVR compliance for Australian fleets.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-AU" className={geistSans.variable}>
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:bg-[#0B1E3B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>
        <Navbar />
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
