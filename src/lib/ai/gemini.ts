import "server-only";
import { createHash } from "node:crypto";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { z } from "zod";
import { serverEnv } from "@/lib/env.server";
import { rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import { withRetry } from "./retry";

export type AiKind = "flyer_copy" | "improve_description" | "suggest_tags" | "translate";
export type AiErrorCode = "aiUnavailable" | "aiBusy" | "aiFailed" | "rateLimited";

export class AiError extends Error {
  constructor(public code: AiErrorCode, message?: string) {
    super(message ?? code);
  }
}

let client: GoogleGenAI | undefined;
function gemini() {
  const key = serverEnv().GEMINI_API_KEY;
  if (!key) throw new AiError("aiUnavailable", "GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey: key });
  return client;
}

/** Per person and per org, so one enthusiastic user can't use up the free tier. */
const USER_LIMIT = { count: 30, windowSeconds: 3600 };
const ORG_LIMIT = { count: 300, windowSeconds: 86_400 };

export function inputHash(kind: AiKind, model: string, input: unknown) {
  return createHash("sha256").update(JSON.stringify({ kind, model, input })).digest("hex");
}

/** Per request; the free tier sometimes hangs for a minute before answering 503. */
const ATTEMPT_TIMEOUT_MS = 20_000;
/** Give up (and tell the user to try again) after this much time in total. */
const TOTAL_BUDGET_MS = 50_000;

/** Models that rejected thinkingLevel MINIMAL, so we stop sending it to them. */
const noMinimalThinking = new Set<string>();

async function callModel(model: string, prompt: { system: string; user: string }, jsonSchema: unknown) {
  const config = {
    systemInstruction: prompt.system,
    responseMimeType: "application/json",
    responseJsonSchema: jsonSchema,
    temperature: 0.9,
    maxOutputTokens: 4096,
    httpOptions: { timeout: ATTEMPT_TIMEOUT_MS },
  };
  try {
    const res = await gemini().models.generateContent({
      model,
      contents: prompt.user,
      // short copy doesn't need "thinking"; it's faster and cheaper without
      config: noMinimalThinking.has(model) ? config : { ...config, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    });
    return res.text ?? "";
  } catch (err) {
    const e = err as { status?: number; name?: string; message?: string };
    if (e.status === 400 && /thinking/i.test(String(e.message)) && !noMinimalThinking.has(model)) {
      noMinimalThinking.add(model);
      return callModel(model, prompt, jsonSchema);
    }
    // timeouts surface as aborts without a status: treat them like a gateway timeout
    if (e.status === undefined && (e.name === "AbortError" || /abort|timed? ?out/i.test(String(e.message)))) {
      throw Object.assign(new Error(`timeout after ${ATTEMPT_TIMEOUT_MS}ms`), { status: 504 });
    }
    throw err;
  }
}

/**
 * Structured JSON from Gemini, validated with Zod, cached in `ai_generations`
 * by (kind, hash of model + inputs). Retries 429/5xx with backoff.
 */
export async function generateJson<S extends z.ZodType>(opts: {
  kind: AiKind;
  schema: S;
  jsonSchema: unknown;
  prompt: { system: string; user: string };
  /** Everything that should change the answer (the cache key). */
  cacheInput: unknown;
  orgId: string;
  eventId?: string | null;
  userId: string;
}): Promise<z.output<S>> {
  const model = serverEnv().GEMINI_MODEL;
  const hash = inputHash(opts.kind, model, opts.cacheInput);
  const admin = createAdminClient();

  const { data: cached } = await admin.from("ai_generations").select("output").eq("kind", opts.kind).eq("input_hash", hash).maybeSingle();
  if (cached) {
    const parsed = opts.schema.safeParse(cached.output);
    if (parsed.success) return parsed.data;
  }

  gemini(); // fail fast with aiUnavailable before spending rate-limit budget
  const [userOk, orgOk] = await Promise.all([
    rateLimit(`ai:user:${opts.userId}`, USER_LIMIT.count, USER_LIMIT.windowSeconds),
    rateLimit(`ai:org:${opts.orgId}`, ORG_LIMIT.count, ORG_LIMIT.windowSeconds),
  ]);
  if (!userOk || !orgOk) throw new AiError("rateLimited");

  // Alternate between the main model and the fallbacks: each has its own free-tier capacity
  const models = [model, ...serverEnv().GEMINI_FALLBACK_MODELS.filter((m) => m !== model)];
  const started = Date.now();
  let output: z.output<S>;
  try {
    output = await withRetry(
      async (attempt) => {
        const text = await callModel(models[(attempt - 1) % models.length], opts.prompt, opts.jsonSchema);
        // treat an unusable answer like a transient error so it's retried
        const unusable = () => Object.assign(new Error("invalid AI output"), { status: 502 });
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw unusable();
        }
        const parsed = opts.schema.safeParse(json);
        if (!parsed.success) throw unusable();
        return parsed.data;
      },
      {
        attempts: 4,
        baseMs: 800,
        deadlineMs: TOTAL_BUDGET_MS - ATTEMPT_TIMEOUT_MS,
        startedAt: started,
        onRetry: (err, attempt, wait) =>
          console.warn(`[ai] ${opts.kind} attempt ${attempt} on ${models[(attempt - 1) % models.length]} failed (${(err as { status?: number }).status}), retrying in ${wait}ms`),
      },
    );
  } catch (err) {
    const status = (err as { status?: number }).status;
    console.error(`[ai] ${opts.kind} failed after ${Date.now() - started}ms (${status ?? "?"}):`, String((err as Error).message).slice(0, 300));
    if (err instanceof AiError) throw err;
    if (status === 429 || status === 503 || status === 504) throw new AiError("aiBusy");
    if (status === 401 || status === 403 || status === 404) throw new AiError("aiUnavailable");
    throw new AiError("aiFailed");
  }

  const { error } = await admin.from("ai_generations").upsert(
    { org_id: opts.orgId, event_id: opts.eventId ?? null, kind: opts.kind, input_hash: hash, model, output: output as NonNullable<Json>, created_by: opts.userId },
    { onConflict: "kind,input_hash", ignoreDuplicates: true },
  );
  if (error) console.error("[ai] cache write failed:", error.message);
  return output;
}
