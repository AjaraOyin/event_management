import { z } from "zod";
import { SLUG_RE } from "@/lib/slug";

export const groupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().max(60).regex(SLUG_RE).optional().or(z.literal("")),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")),
});

export type GroupInput = z.infer<typeof groupSchema>;
