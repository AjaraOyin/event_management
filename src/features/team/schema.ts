import { z } from "zod";

export const INVITE_TTL_DAYS = 7;

export const inviteSchema = z.object({
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  name: z.string().trim().max(160).optional().or(z.literal("")),
  role: z.enum(["moderator", "admin"]).default("moderator"),
  groupIds: z.array(z.uuid()).max(50).default([]),
  locale: z.enum(["en", "fr"]),
});

export type InviteInput = z.input<typeof inviteSchema>;

export const bulkInviteSchema = z.object({
  locale: z.enum(["en", "fr"]),
  invites: z
    .array(
      z.object({
        email: z.email().transform((e) => e.trim().toLowerCase()),
        name: z.string().trim().max(160).nullable(),
        groupIds: z.array(z.uuid()).max(50),
      }),
    )
    .min(1)
    .max(200),
});

export type BulkInviteRowResult = {
  email: string;
  status: "invited" | "alreadyMember" | "alreadyInvited" | "emailQueued" | "failed";
};
