"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

export function ContactForm() {
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [fleetSize, setFleetSize] = useState("11–50 vehicles");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(
      `FleetPulse Pilot Inquiry — ${company || name} (${fleetSize})`,
    );
    const body = encodeURIComponent(
      `Name: ${name}\nCompany: ${company}\nEmail: ${email}\nFleet Size: ${fleetSize}\n\nNotes:\n${message || "Interested in a free FleetPulse pilot."}`,
    );
    window.location.href = `mailto:ops@fleetpulse.com.au?subject=${subject}&body=${body}`;
    setSent(true);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 bg-white p-8 sm:p-10">
      <div>
        <label htmlFor="cf-name" className="block text-sm font-medium text-[#0F172A]">
          Full name
        </label>
        <input
          id="cf-name"
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Alex Mercer"
          className="mt-1.5 w-full bg-[#F5F7FA] px-4 py-3 text-base text-[#0F172A] placeholder:text-slate-500 focus:outline-2 focus:outline-[#047857]"
        />
      </div>

      <div>
        <label htmlFor="cf-company" className="block text-sm font-medium text-[#0F172A]">
          Company
        </label>
        <input
          id="cf-company"
          type="text"
          required
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Leading Transport Co."
          className="mt-1.5 w-full bg-[#F5F7FA] px-4 py-3 text-base text-[#0F172A] placeholder:text-slate-500 focus:outline-2 focus:outline-[#047857]"
        />
      </div>

      <div>
        <label htmlFor="cf-email" className="block text-sm font-medium text-[#0F172A]">
          Work email
        </label>
        <input
          id="cf-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ops@company.com.au"
          className="mt-1.5 w-full bg-[#F5F7FA] px-4 py-3 text-base text-[#0F172A] placeholder:text-slate-500 focus:outline-2 focus:outline-[#047857]"
        />
      </div>

      <div>
        <label htmlFor="cf-size" className="block text-sm font-medium text-[#0F172A]">
          Fleet size
        </label>
        <select
          id="cf-size"
          value={fleetSize}
          onChange={(e) => setFleetSize(e.target.value)}
          className="mt-1.5 w-full bg-[#F5F7FA] px-4 py-3 text-base text-[#0F172A] focus:outline-2 focus:outline-[#047857]"
        >
          <option value="1–10 vehicles">1–10 vehicles (Starter)</option>
          <option value="11–50 vehicles">11–50 vehicles (Business)</option>
          <option value="51–100 vehicles">51–100 vehicles (Business)</option>
          <option value="100+ vehicles">100+ vehicles (Enterprise)</option>
        </select>
      </div>

      <div>
        <label htmlFor="cf-notes" className="block text-sm font-medium text-[#0F172A]">
          Hardware or compliance notes (optional)
        </label>
        <textarea
          id="cf-notes"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Tell us if you already have Teltonika, Naturelink, or Concox trackers, or need NHVR / EV BMS setup."
          className="mt-1.5 w-full bg-[#F5F7FA] px-4 py-3 text-base text-[#0F172A] placeholder:text-slate-500 focus:outline-2 focus:outline-[#047857]"
        />
      </div>

      <button
        type="submit"
        className="w-full cursor-pointer bg-[#0B1E3B] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#112647]"
      >
        Send Inquiry via Email
      </button>

      {sent && (
        <div
          role="status"
          className="flex items-start gap-2.5 bg-[#ECFDF5] p-4 text-sm text-[#065F46]"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            Your default email client should open with your inquiry pre-filled to{" "}
            <strong>ops@fleetpulse.com.au</strong>. You can also email us directly if no mail app opened.
          </span>
        </div>
      )}
    </form>
  );
}
