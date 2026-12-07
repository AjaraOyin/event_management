import { z } from "zod";

export type Question = {
  id: string;
  label: string;
  type: "short_text" | "long_text" | "single_choice" | "multiple_choice" | "checkbox" | "number";
  options: unknown; // jsonb: string[]
  required: boolean;
};

const optionsOf = (q: Question) => (Array.isArray(q.options) ? (q.options as string[]) : []);

/**
 * Builds a validator for one event's custom questions. Answers are stored as
 * { [questionId]: value }; anything not matching a question is dropped.
 */
export function answersSchema(questions: Question[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const q of questions) {
    let field: z.ZodType;
    switch (q.type) {
      case "short_text":
      case "long_text": {
        const s = z.string().trim().max(q.type === "short_text" ? 500 : 3000);
        field = q.required ? s.min(1) : s.optional().or(z.literal(""));
        break;
      }
      case "number": {
        // blank must mean "no answer", not 0 (Number("") === 0)
        const n = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().finite().min(-1e9).max(1e9).optional());
        field = q.required ? n.refine((v) => v !== undefined, "required") : n;
        break;
      }
      case "single_choice": {
        const opts = optionsOf(q);
        const s = z.string().refine((v) => opts.includes(v), "invalidOption");
        field = q.required ? s : s.optional().or(z.literal(""));
        break;
      }
      case "multiple_choice": {
        const opts = optionsOf(q);
        const base = z.array(z.string().refine((v) => opts.includes(v), "invalidOption")).max(opts.length);
        const dedupe = (v: string[]) => [...new Set(v)];
        field = q.required ? base.min(1).transform(dedupe) : base.transform(dedupe).optional();
        break;
      }
      case "checkbox":
        // a required checkbox means "must be ticked" (e.g. accept the rules)
        field = q.required ? z.literal(true) : z.boolean().optional();
        break;
    }
    shape[q.id] = field;
  }
  return z.object(shape).strip();
}

/** Drops empty optional answers so exports stay clean. */
export function compactAnswers(answers: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(answers).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)),
  );
}

/** Members-only events can be limited to email domains (exact or subdomain). */
export function emailDomainAllowed(email: string, domains: string[]) {
  if (!domains.length) return true;
  const d = email.split("@")[1]?.toLowerCase() ?? "";
  return domains.some((allowed) => d === allowed || d.endsWith(`.${allowed}`));
}
