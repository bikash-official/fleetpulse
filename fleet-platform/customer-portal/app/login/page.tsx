"use client";
import { useState } from "react";

export default function CustomerLoginPage() {
  const [email, setEmail] = useState("receiving+1@au-client1.com.au");
  const [msg, setMsg] = useState("");
  return (
    <section style={{ maxWidth: 420, margin: "40px auto", background: "#fff", borderRadius: 12, padding: 24, border: "1px solid #e2e8f0" }}>
      <h1 style={{ marginTop: 0 }}>Customer Portal Sign In</h1>
      <p style={{ fontSize: 13, color: "#475569" }}>Scoped strictly to your organisation&apos;s shipments and ePOD receipts (role: <code>CUSTOMER</code>).</p>
      <input value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", marginBottom: 12 }} />
      <button type="button" onClick={() => setMsg("Use /api/auth/login with your CUSTOMER account credentials.")} style={{ width: "100%", background: "#0B1E3B", color: "#fff", padding: 10, borderRadius: 8, border: 0, fontWeight: 700, cursor: "pointer" }}>Sign In</button>
      {msg && <p style={{ fontSize: 12, color: "#1d4ed8" }}>{msg}</p>}
    </section>
  );
}
