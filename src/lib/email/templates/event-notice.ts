import { formatEventStart, timeZoneLabel } from "@/lib/dates";
import { emailLayout, esc, type EmailBrand } from "../layout";
import { emailTranslator } from "../translator";
import type { OutgoingEmail } from "../providers";

/** "Event cancelled" / "Event details changed" notices to registrants. */
export function eventNoticeEmail(input: {
  kind: "cancelled" | "updated";
  locale: "en" | "fr";
  to: { email: string; name?: string | null };
  brand: EmailBrand;
  event: { title: string; startsAt: string; timezone: string; place: string };
  reason?: string | null;
  url: string;
}): OutgoingEmail {
  const t = emailTranslator(input.locale);
  const when = `${formatEventStart(input.event.startsAt, input.event.timezone, input.locale)} (${timeZoneLabel(input.event.timezone, new Date(input.event.startsAt), input.locale)})`;
  const greeting = input.to.name ? t("common.greetingName", { name: input.to.name }) : t("common.greeting");
  const lead = t(`notice.${input.kind}.body`, { event: input.event.title });

  const details = input.kind === "updated"
    ? `<p style="margin:12px 0 0"><strong>${esc(t("common.when"))}</strong> ${esc(when)}<br><strong>${esc(t("common.where"))}</strong> ${esc(input.event.place)}</p>`
    : "";
  const reason = input.reason ? `<p style="margin:12px 0 0;color:#52525b">${esc(t("notice.cancelled.reason"))} ${esc(input.reason)}</p>` : "";

  return {
    to: input.to,
    subject: t(`notice.${input.kind}.subject`, { event: input.event.title }),
    html: emailLayout({
      brand: input.brand,
      preheader: lead,
      bodyHtml: `<p style="margin:0 0 12px">${esc(greeting)}</p><p style="margin:0">${esc(lead)}</p>${details}${reason}`,
      cta: { label: t(`notice.${input.kind}.cta`), url: input.url },
      footer: t("common.footer", { org: input.brand.orgName }),
    }),
    text: [
      greeting, "", lead,
      ...(input.kind === "updated" ? ["", `${t("common.when")} ${when}`, `${t("common.where")} ${input.event.place}`] : []),
      ...(input.reason ? ["", `${t("notice.cancelled.reason")} ${input.reason}`] : []),
      "", `${t(`notice.${input.kind}.cta`)}: ${input.url}`,
    ].join("\n"),
  };
}
