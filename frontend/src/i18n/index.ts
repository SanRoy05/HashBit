// Lightweight i18n: 5 locales, flat keys, with simple {var} interpolation.
import { useEffect, useState } from "react";
import { storage } from "@/src/utils/storage";

import en from "./locales/en";
import hi from "./locales/hi";
import es from "./locales/es";
import ar from "./locales/ar";
import zh from "./locales/zh";

export type Locale = "en" | "hi" | "es" | "ar" | "zh";

const dict: Record<Locale, Record<string, string>> = { en, hi, es, ar, zh };

export const LOCALES: { code: Locale; name: string; native: string }[] = [
  { code: "en", name: "English", native: "English" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "zh", name: "Chinese", native: "中文" },
];

const STORE_KEY = "cloudhash_locale";

let currentLocale: Locale = "en";
const listeners = new Set<() => void>();

export async function initLocale() {
  const saved = await storage.getItem<string>(STORE_KEY, "");
  if (saved && dict[saved as Locale]) {
    currentLocale = saved as Locale;
  }
}

export async function setLocale(locale: Locale) {
  if (!dict[locale]) return;
  currentLocale = locale;
  await storage.setItem(STORE_KEY, locale);
  listeners.forEach((l) => l());
}

export function getLocale(): Locale {
  return currentLocale;
}

export function isRTL(): boolean {
  return currentLocale === "ar";
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let str = dict[currentLocale][key] ?? dict.en[key] ?? key;
  if (vars) {
    Object.keys(vars).forEach((k) => {
      str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(vars[k]));
    });
  }
  return str;
}

export function useT() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((x) => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return { t, locale: currentLocale, isRTL: currentLocale === "ar" };
}
