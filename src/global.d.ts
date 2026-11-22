import type en from "../messages/en.json";
import type { locales } from "@/i18n/config";

// Type-safe translation keys: t("login.title") autocompletes and typos fail type-check.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof locales)[number];
    Messages: typeof en;
  }
}
