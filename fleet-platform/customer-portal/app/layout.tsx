import Link from "next/link";

export const metadata = {
  title: "FleetPulse Customer Portal — Live Shipments & ePOD",
};

export default function CustomerPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "Inter, system-ui, sans-serif",
          background: "#f8fafc",
          color: "#0f172a",
        }}
      >
        <header
          style={{
            background: "#0B1E3B",
            color: "#fff",
            padding: "14px 24px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <strong>FleetPulse Customer Portal</strong>
          <nav style={{ display: "flex", gap: 16, fontSize: 13 }}>
            <Link href="/shipments" style={{ color: "#93c5fd", textDecoration: "none" }}>
              Shipments
            </Link>
            <Link href="/profile" style={{ color: "#93c5fd", textDecoration: "none" }}>
              Profile
            </Link>
            <Link href="/login" style={{ color: "#93c5fd", textDecoration: "none" }}>
              Sign In
            </Link>
          </nav>
        </header>
        <main style={{ maxWidth: 1120, margin: "0 auto", padding: 24 }}>{children}</main>
      </body>
    </html>
  );
}
