import { z } from "zod";

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((d) => d.replace(/^@/, ""))
  .pipe(z.string().regex(/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/));

export const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  timezone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }),
  default_locale: z.enum(["en", "fr"]),
  default_registration_mode: z.enum(["members_only", "email_verified", "open"]),
  allowed_email_domains: z.array(domain).max(20),
  require_event_approval: z.boolean(),
  is_public: z.boolean(),
  group_label_singular: z.object({ en: z.string().trim().min(1).max(30), fr: z.string().trim().min(1).max(30) }),
  group_label_plural: z.object({ en: z.string().trim().min(1).max(30), fr: z.string().trim().min(1).max(30) }),
});

export type SettingsInput = z.input<typeof settingsSchema>;

/** "andrew.cmu.edu, @cmu.edu\nexample.org" -> ["andrew.cmu.edu", "@cmu.edu", "example.org"] */
export function splitDomains(text: string) {
  return text.split(/[\s,;]+/).map((d) => d.trim()).filter(Boolean);
}
