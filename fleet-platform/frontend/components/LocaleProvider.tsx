"use client";

import { NextIntlClientProvider } from "next-intl";
import { useEffect, useState } from "react";
import enMessages from "@/messages/en.json";
import hiMessages from "@/messages/hi.json";
import neMessages from "@/messages/ne.json";

export type AppLocale = "en" | "ne" | "hi";

const MESSAGES_MAP: Record<AppLocale, typeof enMessages> = {
  en: enMessages,
  ne: neMessages,
  hi: hiMessages,
};

const RTL_LOCALES = new Set<string>(["ar", "ur", "fa", "he"]);

function normalizeLocale(value: string | null | undefined): AppLocale {
  if (value === "ne" || value === "hi") return value;
  return "en";
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<AppLocale>("en");

  useEffect(() => {
    const applyLocale = (next: AppLocale) => {
      setLocale(next);
      document.documentElement.lang = next === "en" ? "en-AU" : next;
      document.documentElement.dir = RTL_LOCALES.has(next) ? "rtl" : "ltr";
    };

    try {
      const saved = normalizeLocale(
        window.localStorage.getItem("fleetpulse_locale"),
      );
      void Promise.resolve().then(() => applyLocale(saved));
    } catch {
      // ignore storage errors
    }

    const onLocaleChange = (event: Event) => {
      const custom = event as CustomEvent<string>;
      applyLocale(normalizeLocale(custom.detail));
    };

    window.addEventListener("fleetpulse-locale-change", onLocaleChange);
    return () => {
      window.removeEventListener("fleetpulse-locale-change", onLocaleChange);
    };
  }, []);

  return (
    <NextIntlClientProvider
      locale={locale === "en" ? "en-AU" : locale}
      messages={MESSAGES_MAP[locale]}
      timeZone="Australia/Sydney"
    >
      {children}
    </NextIntlClientProvider>
  );
}
