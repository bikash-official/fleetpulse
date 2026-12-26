"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Mic } from "lucide-react";

interface SpeechRec {
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

export function VoiceSearchButton() {
  const router = useRouter();
  const [listening, setListening] = useState(false);

  const startVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRec;
      webkitSpeechRecognition?: new () => SpeechRec;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      router.push("/tracking");
      return;
    }
    const rec = new Rec();
    rec.lang = "en-AU";
    rec.onresult = (event) => {
      const phrase = event.results[0]?.[0]?.transcript ?? "";
      const cleaned = phrase
        .replace(/hey fleetpulse/gi, "")
        .replace(/show( me)?( all)?/gi, "")
        .trim();
      if (cleaned) {
        router.push(`/tracking?search=${encodeURIComponent(cleaned)}`);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  return (
    <button
      type="button"
      onClick={startVoice}
      aria-label="Voice search FleetPulse"
      title="Voice search: e.g. 'Hey FleetPulse, show Western Sydney'"
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${
        listening
          ? "border-[#3B82F6] bg-blue-50 text-[#3B82F6] animate-pulse"
          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-300"
      }`}
    >
      <Mic className="h-4 w-4" />
    </button>
  );
}
