import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Integrations Marketplace | FleetPulse",
  description:
    "Authenticated FleetPulse workspace for fuel card imports, toll statements, accounting connector status, and Zapier webhook subscriptions.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function IntegrationsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
