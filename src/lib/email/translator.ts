import { createTranslator } from "use-intl/core";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";

/** Translator for a recipient's language (emails don't follow the sender's UI language). */
export function emailTranslator(locale: "en" | "fr") {
  return createTranslator({ locale, messages: locale === "fr" ? fr : en, namespace: "emails" });
}
