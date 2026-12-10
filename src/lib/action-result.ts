/**
 * Uniform return shape for server actions. `error` is a key under the
 * `errors` namespace in messages/*.json, so the client can show it in the
 * user's language.
 */
export type ActionError =
  | "forbidden" | "invalid" | "notFound" | "conflict" | "slugTaken" | "hasEvents"
  | "alreadyMember" | "alreadyInvited" | "quota" | "emailFailed" | "lastAdmin" | "hasRegistrations"
  | "rateLimited" | "captcha" | "generic"
  | "aiUnavailable" | "aiBusy" | "aiFailed";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: ActionError; fields?: Record<string, string>; detail?: Record<string, string | number> };

export const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data });
export const fail = (
  error: ActionError,
  extra?: { fields?: Record<string, string>; detail?: Record<string, string | number> },
): { ok: false; error: ActionError; fields?: Record<string, string>; detail?: Record<string, string | number> } => ({
  ok: false,
  error,
  ...extra,
});

/** Maps common Postgres error codes to user-facing errors. */
export function fromPgError(err: { code?: string; message?: string } | null | undefined): ActionError {
  if (!err) return "generic";
  if (err.code === "23505") return "conflict";
  if (err.code === "23503") return "hasEvents";
  if (err.code === "42501") return "forbidden";
  return "generic";
}
