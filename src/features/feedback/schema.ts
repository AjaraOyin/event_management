import { z } from "zod";

export const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(2000)
    .transform((s) => s || null)
    .nullable()
    .optional(),
});
export type FeedbackInput = z.input<typeof feedbackSchema>;
