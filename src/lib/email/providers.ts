import "server-only";

export type OutgoingEmail = {
  to: { email: string; name?: string | null };
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  attachments?: { filename: string; content: string /* base64 */; contentType: string }[];
};

export type ProviderResult = { ok: true; providerId: string } | { ok: false; error: string; retryable: boolean };

export interface EmailProvider {
  name: "console" | "mailpit" | "brevo";
  /** Real providers must never be used for reserved test domains (seed data). */
  deliversForReal: boolean;
  send(from: { email: string; name: string }, msg: OutgoingEmail): Promise<ProviderResult>;
}

/** Prints the email to the terminal. Zero setup. */
export const consoleProvider: EmailProvider = {
  name: "console",
  deliversForReal: false,
  async send(from, msg) {
    console.info(
      `\n📧 [email:console] ${from.name} <${from.email}> → ${msg.to.email}\n   Subject: ${msg.subject}\n${msg.text
        .split("\n")
        .map((l) => `   ${l}`)
        .join("\n")}\n`,
    );
    return { ok: true, providerId: `console-${Date.now()}` };
  },
};

/** Local Supabase's Mailpit inbox (http://127.0.0.1:54324): real-looking mail, nothing leaves your machine. */
export function mailpitProvider(baseUrl = "http://127.0.0.1:54324"): EmailProvider {
  return {
    name: "mailpit",
    deliversForReal: false,
    async send(from, msg) {
      try {
        const res = await fetch(`${baseUrl}/api/v1/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            From: { Email: from.email, Name: from.name },
            To: [{ Email: msg.to.email, Name: msg.to.name ?? "" }],
            ReplyTo: msg.replyTo ? [{ Email: msg.replyTo }] : undefined,
            Subject: msg.subject,
            HTML: msg.html,
            Text: msg.text,
            Attachments: msg.attachments?.map((a) => ({ Filename: a.filename, Content: a.content, ContentType: a.contentType })),
          }),
        });
        if (!res.ok) return { ok: false, error: `mailpit ${res.status}`, retryable: true };
        const body = (await res.json()) as { ID?: string };
        return { ok: true, providerId: body.ID ?? "mailpit" };
      } catch (e) {
        return { ok: false, error: `mailpit unreachable: ${(e as Error).message}`, retryable: true };
      }
    },
  };
}

/** Brevo transactional API (free tier: 300/day). */
export function brevoProvider(apiKey: string): EmailProvider {
  return {
    name: "brevo",
    deliversForReal: true,
    async send(from, msg) {
      try {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            sender: from,
            to: [{ email: msg.to.email, ...(msg.to.name ? { name: msg.to.name } : {}) }],
            ...(msg.replyTo ? { replyTo: { email: msg.replyTo } } : {}),
            subject: msg.subject,
            htmlContent: msg.html,
            textContent: msg.text,
            ...(msg.attachments?.length ? { attachment: msg.attachments.map((a) => ({ name: a.filename, content: a.content })) } : {}),
          }),
        });
        if (res.ok) {
          const body = (await res.json()) as { messageId?: string };
          return { ok: true, providerId: body.messageId ?? "brevo" };
        }
        const detail = await res.text();
        // 429 = rate/quota limit, 5xx = their side: worth retrying later
        return { ok: false, error: `brevo ${res.status}: ${detail.slice(0, 300)}`, retryable: res.status === 429 || res.status >= 500 };
      } catch (e) {
        return { ok: false, error: `brevo unreachable: ${(e as Error).message}`, retryable: true };
      }
    },
  };
}
