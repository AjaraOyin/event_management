import "server-only";
import { z } from "zod";

const optional = z.string().optional().transform((v) => (v ? v : undefined));

const schema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(1),
  TOKEN_SECRET: z.string().min(32, "TOKEN_SECRET must be at least 32 chars"),
  CRON_SECRET: z.string().min(16),
  SINGLE_ORG_SLUG: optional,
  EMAIL_PROVIDER: z.enum(["brevo", "mailpit", "console"]).default("console"),
  BREVO_API_KEY: optional,
  EMAIL_FROM_ADDRESS: optional,
  EMAIL_FROM_NAME: z.string().default("Gather"),
  EMAIL_DAILY_LIMIT: z.coerce.number().int().positive().default(250),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  /** Tried in turn when the main model is overloaded (comma-separated). */
  GEMINI_FALLBACK_MODELS: z
    .string()
    .default("gemini-3.1-flash-lite")
    .transform((v) => v.split(",").map((m) => m.trim()).filter(Boolean)),
  UNSPLASH_ACCESS_KEY: optional,
});

let cached: z.infer<typeof schema> | undefined;

/** Server-only env, validated on first use so a bad .env fails loudly. */
export function serverEnv() {
  cached ??= schema.parse(process.env);
  return cached;
}
