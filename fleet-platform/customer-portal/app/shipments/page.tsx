"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3011";

interface ShipmentRow { id: string; code: string; status: string; pickupAddress: string; deliveryAddress: string; podNote?: string | null }

export default function CustomerShipmentsPage() {
  const [items, setItems] = useState<ShipmentRow[]>([]);
  useEffect(() => {
    fetch(`${API}/api/shipments`, { headers: { "x-tenant-id": "tenant_fleetpulse_sydney" } })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => undefined);
  }, []);
  return (
    <section>
      <h1>Your Shipments ({items.length})</h1>
      <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e2e8f0", overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead style={{ background: "#f1f5f9", textAlign: "left" }}>
            <tr><th style={{ padding: 10 }}>Code</th><th style={{ padding: 10 }}>Status</th><th style={{ padding: 10 }}>Destination</th><th style={{ padding: 10 }}>ePOD</th></tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                <td style={{ padding: 10, fontFamily: "monospace", fontWeight: 700 }}><a href={`/shipment/${s.id}`}>{s.code}</a></td>
                <td style={{ padding: 10 }}>{s.status}</td>
                <td style={{ padding: 10 }}>{s.deliveryAddress}</td>
                <td style={{ padding: 10 }}>{s.podNote ?? "Pending delivery"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
