import { emailLayout, esc, type EmailBrand } from "../layout";
import { emailTranslator } from "../translator";
import type { OutgoingEmail } from "../providers";

export function inviteEmail(input: {
  locale: "en" | "fr";
  to: { email: string; name?: string | null };
  brand: EmailBrand;
  inviterName: string;
  role: "admin" | "moderator";
  groupNames: string[];
  url: string;
  expiresInDays: number;
}): OutgoingEmail {
  const t = emailTranslator(input.locale);
  const role = t(`invite.role.${input.role}`);
  const groups = input.groupNames.length
    ? `<p style="margin:0 0 8px">${esc(t("invite.groups"))}</p><ul style="margin:0 0 8px;padding-left:20px">${input.groupNames
        .map((g) => `<li><strong>${esc(g)}</strong></li>`)
        .join("")}</ul>`
    : "";
  const greeting = input.to.name ? t("invite.greetingName", { name: input.to.name }) : t("invite.greeting");
  const intro = t("invite.intro", { inviter: input.inviterName, org: input.brand.orgName, role });

  const bodyHtml = `<p style="margin:0 0 12px">${esc(greeting)}</p>
<p style="margin:0 0 12px">${esc(intro)}</p>${groups}
<p style="margin:12px 0 0;color:#52525b">${esc(t("invite.expires", { days: input.expiresInDays }))}</p>`;

  return {
    to: input.to,
    subject: t("invite.subject", { org: input.brand.orgName }),
    html: emailLayout({
      brand: input.brand,
      preheader: intro,
      bodyHtml,
      cta: { label: t("invite.cta"), url: input.url },
      footer: t("invite.footer"),
    }),
    text: [
      greeting,
      "",
      intro,
      ...(input.groupNames.length ? ["", t("invite.groups"), ...input.groupNames.map((g) => `  - ${g}`)] : []),
      "",
      `${t("invite.cta")}: ${input.url}`,
      "",
      t("invite.expires", { days: input.expiresInDays }),
      "",
      t("invite.footer"),
    ].join("\n"),
  };
}
