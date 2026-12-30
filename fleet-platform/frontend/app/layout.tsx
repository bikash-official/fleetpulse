import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ObserveInit } from "@/components/ObserveInit";
import { FirebaseInit } from "@/components/FirebaseInit";
import { LocaleProvider } from "@/components/LocaleProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2563eb",
};

export const metadata: Metadata = {
  title: "FleetPulse — Enterprise Fleet Management & GPS Telematics",
  description:
    "Multi-tenant GPS fleet telematics, live Sydney tracking, EV BMS monitoring, NHVR E-Log compliance, and operational analytics.",
  manifest: "/manifest.json",
  openGraph: {
    locale: "en_AU",
    type: "website",
    title: "FleetPulse — Enterprise Fleet Management & GPS Telematics",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FleetPulse",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en-AU"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-white text-[#0F172A] font-sans dark:bg-[#071222] dark:text-slate-100">
        <ThemeProvider>
          <LocaleProvider>{children}</LocaleProvider>
        </ThemeProvider>
        <ObserveInit />
        <FirebaseInit />
      </body>
    </html>
  );
}
