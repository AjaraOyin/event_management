import { emailLayout, esc, type EmailBrand } from "../layout";
import { emailTranslator } from "../translator";
import type { OutgoingEmail } from "../providers";
import { whenWhere, type TicketEmailEvent } from "./registration";

/** "See you tomorrow" reminder, sent by the daily cron to confirmed registrants. */
export function reminderEmail(input: {
  locale: "en" | "fr";
  to: { email: string; name: string };
  brand: EmailBrand;
  event: TicketEmailEvent;
  /** whether the event starts on the recipient's "today" (cron ran the same morning) */
  today: boolean;
  links: { ticket: string; cancel: string; qrImage: string };
}): OutgoingEmail {
  const t = emailTranslator(input.locale);
  const { when, place, link } = whenWhere(t, input.event, input.locale, true);
  const greeting = t("common.greetingName", { name: input.to.name });
  const lead = t(input.today ? "reminder.bodyToday" : "reminder.bodyTomorrow", { event: input.event.title });
  const online = link ? `<br><strong>${esc(t("common.joinOnline"))}</strong> <a href="${esc(link)}">${esc(link)}</a>` : "";
  const qr = input.event.location_type !== "online"
    ? `<p style="margin:20px 0 4px;text-align:center"><img src="${esc(input.links.qrImage)}" alt="${esc(t("ticket.qrAlt"))}" width="160" height="160" style="width:160px;height:160px;border:1px solid #e4e4e7;border-radius:12px;padding:6px"></p>
       <p style="margin:0 0 8px;text-align:center;font-size:13px;color:#52525b">${esc(t("ticket.showQr"))}</p>`
    : "";

  return {
    to: input.to,
    subject: t(input.today ? "reminder.subjectToday" : "reminder.subjectTomorrow", { event: input.event.title }),
    html: emailLayout({
      brand: input.brand,
      preheader: lead,
      bodyHtml: `<p style="margin:0 0 12px">${esc(greeting)}</p>
<p style="margin:0 0 12px">${esc(lead)}</p>
<p style="margin:0;padding:12px 14px;background:#fafafa;border-radius:10px"><strong>${esc(input.event.title)}</strong><br>
<strong>${esc(t("common.when"))}</strong> ${esc(when)}<br><strong>${esc(t("common.where"))}</strong> ${esc(place)}${online}</p>
${qr}
<p style="margin:16px 0 0;font-size:13px;color:#52525b">${esc(t("reminder.cantMakeIt"))} <a href="${esc(input.links.cancel)}" style="color:#52525b">${esc(t("ticket.cancelLink"))}</a></p>`,
      cta: { label: t("ticket.viewTicket"), url: input.links.ticket },
      footer: t("common.footer", { org: input.brand.orgName }),
    }),
    text: [
      greeting, "", lead, "",
      input.event.title,
      `${t("common.when")} ${when}`,
      `${t("common.where")} ${place}`,
      ...(link ? [`${t("common.joinOnline")} ${link}`] : []),
      "", `${t("ticket.viewTicket")}: ${input.links.ticket}`,
      `${t("reminder.cantMakeIt")} ${t("ticket.cancelLink")}: ${input.links.cancel}`,
    ].join("\n"),
  };
}

/** Post-event "how was it?" email with one-tap star links (the page still needs a click to submit). */
export function feedbackRequestEmail(input: {
  locale: "en" | "fr";
  to: { email: string; name: string };
  brand: EmailBrand;
  event: { title: string };
  url: string;
}): OutgoingEmail {
  const t = emailTranslator(input.locale);
  const greeting = t("common.greetingName", { name: input.to.name });
  const lead = t("feedback.body", { event: input.event.title });
  const stars = [1, 2, 3, 4, 5]
    .map((n) => `<a href="${esc(`${input.url}?rating=${n}`)}" title="${esc(t("feedback.starTitle", { n }))}" style="display:inline-block;margin:0 3px;padding:9px 12px;border:1px solid #e4e4e7;border-radius:10px;font-size:16px;font-weight:600;line-height:1;color:#18181b;text-decoration:none">${n}&nbsp;<span style="color:#f59e0b">★</span></a>`)
    .join("");

  return {
    to: input.to,
    subject: t("feedback.subject", { event: input.event.title }),
    html: emailLayout({
      brand: input.brand,
      preheader: lead,
      bodyHtml: `<p style="margin:0 0 12px">${esc(greeting)}</p>
<p style="margin:0 0 12px">${esc(lead)}</p>
<p style="margin:16px 0 4px;text-align:center">${stars}</p>
<p style="margin:0;text-align:center;font-size:12px;color:#71717a">${esc(t("feedback.tapStar"))}</p>`,
      cta: { label: t("feedback.cta"), url: input.url },
      footer: t("common.footer", { org: input.brand.orgName }),
    }),
    text: [greeting, "", lead, "", `${t("feedback.cta")}: ${input.url}`].join("\n"),
  };
}
