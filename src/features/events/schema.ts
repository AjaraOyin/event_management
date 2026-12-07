import { z } from "zod";
import { isValidTimeZone, WALL_TIME_RE } from "@/lib/datetime";

export const QUESTION_TYPES = ["short_text", "long_text", "single_choice", "multiple_choice", "checkbox", "number"] as const;
export const CHOICE_TYPES: readonly string[] = ["single_choice", "multiple_choice"];
export const MAX_QUESTIONS = 20;

export const questionSchema = z
  .object({
    id: z.uuid().optional(),
    label: z.string().trim().min(1).max(200),
    help_text: z.string().trim().max(300).optional().or(z.literal("")),
    type: z.enum(QUESTION_TYPES),
    // typed one per line in the form: blank lines are dropped
    options: z
      .array(z.string().max(100))
      .max(30)
      .default([])
      .transform((opts) => [...new Set(opts.map((o) => o.trim()).filter(Boolean))]),
    required: z.boolean().default(false),
  })
  .superRefine((q, ctx) => {
    if (CHOICE_TYPES.includes(q.type) && q.options.length < 2) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "minOptions" });
    }
  });

const wall = z.string().regex(WALL_TIME_RE);
const optionalWall = wall.optional().or(z.literal(""));
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export const eventFormSchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    group_id: z.uuid(),
    description_html: z.string().max(50_000).default(""),
    content_locale: z.enum(["en", "fr"]),
    // optional version in the other language
    translation_title: optionalText(160),
    translation_description_html: z.string().max(50_000).optional().or(z.literal("")),
    category: optionalText(60),
    tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
    starts_at_local: wall,
    ends_at_local: wall,
    timezone: z.string().refine(isValidTimeZone),
    location_type: z.enum(["in_person", "online", "hybrid"]),
    venue: optionalText(160),
    address: optionalText(300),
    online_url: z.url({ protocol: /^https?$/ }).max(500).optional().or(z.literal("")),
    cover_path: z.string().max(300).nullable().default(null),
    capacity: z.number().int().positive().max(100_000).nullable(),
    waitlist_enabled: z.boolean(),
    registration_mode: z.enum(["members_only", "email_verified", "open"]),
    registration_opens_local: optionalWall,
    registration_deadline_local: optionalWall,
    checkin_method: z.enum(["ticket", "venue", "both"]),
    checkin_opens_minutes: z.number().int().min(0).max(1440),
    allow_walk_ins: z.boolean(),
    contact_name: optionalText(120),
    contact_email: z.email().max(254).optional().or(z.literal("")),
    questions: z.array(questionSchema).max(MAX_QUESTIONS).default([]),
  })
  .superRefine((e, ctx) => {
    // Same timezone, same format: string comparison is chronological
    if (e.ends_at_local <= e.starts_at_local) ctx.addIssue({ code: "custom", path: ["ends_at_local"], message: "endBeforeStart" });
    if (e.location_type !== "online" && !e.venue) ctx.addIssue({ code: "custom", path: ["venue"], message: "required" });
    if (e.location_type !== "in_person" && !e.online_url) ctx.addIssue({ code: "custom", path: ["online_url"], message: "required" });
    if (e.registration_deadline_local && e.registration_deadline_local > e.ends_at_local) {
      ctx.addIssue({ code: "custom", path: ["registration_deadline_local"], message: "deadlineAfterEnd" });
    }
    if (e.registration_opens_local && e.registration_deadline_local && e.registration_opens_local >= e.registration_deadline_local) {
      ctx.addIssue({ code: "custom", path: ["registration_opens_local"], message: "opensAfterDeadline" });
    }
  });

export type EventFormValues = z.input<typeof eventFormSchema>;
export type EventFormParsed = z.output<typeof eventFormSchema>;
export type QuestionInput = z.input<typeof questionSchema>;
