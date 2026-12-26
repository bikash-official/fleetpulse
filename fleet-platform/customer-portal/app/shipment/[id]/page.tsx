"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3011";

export default function ShipmentDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<{ id: string; code: string; status: string; pickupAddress: string; deliveryAddress: string; eta?: string; podNote?: string; deliveredAt?: string } | null>(null);
  const [podNote, setPodNote] = useState("Signed cleanly by receiving dock supervisor");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!params?.id) return;
    fetch(`${API}/api/shipments/${params.id}`, { headers: { "x-tenant-id": "tenant_fleetpulse_sydney" } })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => undefined);
  }, [params?.id]);

  const completePod = async () => {
    if (!data) return;
    const res = await fetch(`${API}/api/shipments/${data.id}/pod`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": "tenant_fleetpulse_sydney" },
      body: JSON.stringify({ podNote, podSignatureUrl: "data:image/svg+xml;utf8,<svg/>" }),
    });
    if (res.ok) {
      const updated = await res.json();
      setData(updated.shipment);
      setMsg("ePOD recorded and customer notified via Email & SMS.");
    }
  };

  if (!data) return <p>Loading shipment ePOD details...</p>;
  return (
    <section style={{ background: "#fff", borderRadius: 12, padding: 24, border: "1px solid #e2e8f0" }}>
      <h1>Shipment {data.code} — {data.status}</h1>
      <p><strong>Pickup:</strong> {data.pickupAddress}</p>
      <p><strong>Delivery:</strong> {data.deliveryAddress}</p>
      <p><strong>ETA:</strong> {data.eta ? data.eta.slice(0, 16).replace("T", " ") : "TBD"}</p>
      <p><strong>ePOD Receipt:</strong> {data.podNote ?? "Awaiting signature & photo"}</p>
      {data.deliveredAt && <p><strong>Delivered At:</strong> {data.deliveredAt.slice(0, 19).replace("T", " ")} UTC</p>}
      {data.status !== "DELIVERED" && (
        <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid #e2e8f0" }}>
          <input value={podNote} onChange={(e) => setPodNote(e.target.value)} style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", marginBottom: 10 }} />
          <button type="button" onClick={() => void completePod()} style={{ background: "#0B1E3B", color: "#fff", padding: "10px 16px", borderRadius: 8, border: 0, fontWeight: 700, cursor: "pointer" }}>
            Complete Delivery (Capture ePOD &amp; Notify Customer)
          </button>
        </div>
      )}
      {msg && <p style={{ fontSize: 12, color: "#15803d", fontWeight: 600 }}>{msg}</p>}
    </section>
  );
}
