import { formatEventStart, timeZoneLabel } from "@/lib/dates";
import { buildIcs } from "@/lib/ics";
import { emailLayout, esc, type EmailBrand } from "../layout";
import { emailTranslator } from "../translator";
import type { OutgoingEmail } from "../providers";

export type TicketEmailEvent = {
  id: string;
  title: string;
  slug: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  location_type: "in_person" | "online" | "hybrid";
  venue: string | null;
  address: string | null;
  online_url: string | null;
};

export function whenWhere(t: ReturnType<typeof emailTranslator>, e: TicketEmailEvent, locale: "en" | "fr", includeLink: boolean) {
  const when = `${formatEventStart(e.starts_at, e.timezone, locale)} (${timeZoneLabel(e.timezone, new Date(e.starts_at), locale)})`;
  const place = e.location_type === "online" ? t("common.online") : [e.venue, e.address].filter(Boolean).join(", ");
  const link = includeLink && e.location_type !== "in_person" && e.online_url ? e.online_url : null;
  return { when, place, link };
}

/**
 * Confirmation ("here is your ticket"), waitlist notice, or promotion from
 * the waitlist. Confirmed tickets include the QR image, the online link (if
 * any) and an .ics attachment.
 */
export function ticketEmail(input: {
  kind: "confirmed" | "waitlisted" | "promoted";
  locale: "en" | "fr";
  to: { email: string; name: string };
  brand: EmailBrand;
  event: TicketEmailEvent;
  links: { ticket: string; cancel: string; qrImage: string; eventPage: string };
  /** short code for self check-in without the QR */
  code?: string;
}): OutgoingEmail {
  const t = emailTranslator(input.locale);
  const hasSeat = input.kind !== "waitlisted";
  const { when, place, link } = whenWhere(t, input.event, input.locale, hasSeat);
  const greeting = t("common.greetingName", { name: input.to.name });
  const lead = t(`ticket.${input.kind}.body`, { event: input.event.title });

  const qr = hasSeat
    ? `<p style="margin:20px 0 4px;text-align:center"><img src="${esc(input.links.qrImage)}" alt="${esc(t("ticket.qrAlt"))}" width="200" height="200" style="width:200px;height:200px;border:1px solid #e4e4e7;border-radius:12px;padding:8px"></p>
       <p style="margin:0 0 8px;text-align:center;font-size:13px;color:#52525b">${esc(t("ticket.showQr"))}</p>
       ${input.code ? `<p style="margin:0 0 8px;text-align:center;font-size:13px;color:#52525b">${esc(t("ticket.code"))} <strong style="font-family:ui-monospace,Menlo,monospace;font-size:16px;letter-spacing:3px;color:#18181b">${esc(input.code)}</strong></p>` : ""}`
    : "";
  const online = link ? `<br><strong>${esc(t("common.joinOnline"))}</strong> <a href="${esc(link)}">${esc(link)}</a>` : "";

  const bodyHtml = `<p style="margin:0 0 12px">${esc(greeting)}</p>
<p style="margin:0 0 12px">${esc(lead)}</p>
<p style="margin:0;padding:12px 14px;background:#fafafa;border-radius:10px"><strong>${esc(input.event.title)}</strong><br>
<strong>${esc(t("common.when"))}</strong> ${esc(when)}<br><strong>${esc(t("common.where"))}</strong> ${esc(place)}${online}</p>
${qr}
<p style="margin:16px 0 0;font-size:13px;color:#52525b">${esc(t("ticket.cantMakeIt"))} <a href="${esc(input.links.cancel)}" style="color:#52525b">${esc(t("ticket.cancelLink"))}</a></p>`;

  const ics = hasSeat
    ? [{
        filename: "event.ics",
        contentType: "text/calendar",
        content: Buffer.from(
          buildIcs({
            uid: `${input.event.id}@gather`,
            title: input.event.title,
            description: `${input.links.ticket}${link ? `\n${link}` : ""}`,
            location: input.event.location_type === "online" ? (link ?? input.links.eventPage) : place,
            url: input.links.eventPage,
            start: input.event.starts_at,
            end: input.event.ends_at,
          }),
        ).toString("base64"),
      }]
    : undefined;

  return {
    to: input.to,
    subject: t(`ticket.${input.kind}.subject`, { event: input.event.title }),
    html: emailLayout({
      brand: input.brand,
      preheader: lead,
      bodyHtml,
      cta: { label: hasSeat ? t("ticket.viewTicket") : t("ticket.viewStatus"), url: input.links.ticket },
      footer: t("common.footer", { org: input.brand.orgName }),
    }),
    text: [
      greeting, "", lead, "", input.event.title, `${t("common.when")} ${when}`, `${t("common.where")} ${place}`,
      ...(link ? [`${t("common.joinOnline")} ${link}`] : []),
      ...(hasSeat && input.code ? ["", `${t("ticket.code")} ${input.code}`] : []),
      "", `${hasSeat ? t("ticket.viewTicket") : t("ticket.viewStatus")}: ${input.links.ticket}`,
      "", `${t("ticket.cantMakeIt")} ${input.links.cancel}`,
    ].join("\n"),
    attachments: ics,
  };
}

/** 6-digit code + one-click confirm link for "open with email verification". */
export function verificationEmail(input: {
  locale: "en" | "fr";
  to: { email: string; name: string };
  brand: EmailBrand;
  eventTitle: string;
  code: string;
  confirmUrl: string;
  minutes: number;
}): OutgoingEmail {
  const t = emailTranslator(input.locale);
  const lead = t("verify.body", { event: input.eventTitle });
  const code = `<p style="margin:20px 0;text-align:center"><span style="display:inline-block;font-family:ui-monospace,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;padding:12px 20px;background:#f4f4f5;border-radius:12px">${esc(input.code)}</span></p>`;
  return {
    to: input.to,
    subject: t("verify.subject", { code: input.code, event: input.eventTitle }),
    html: emailLayout({
      brand: input.brand,
      preheader: lead,
      bodyHtml: `<p style="margin:0 0 12px">${esc(t("common.greetingName", { name: input.to.name }))}</p><p style="margin:0">${esc(lead)}</p>${code}<p style="margin:0;color:#52525b">${esc(t("verify.expires", { minutes: input.minutes }))}</p>`,
      cta: { label: t("verify.cta"), url: input.confirmUrl },
      footer: t("verify.footer"),
    }),
    text: [t("common.greetingName", { name: input.to.name }), "", lead, "", input.code, "", `${t("verify.cta")}: ${input.confirmUrl}`, "", t("verify.expires", { minutes: input.minutes })].join("\n"),
  };
}
