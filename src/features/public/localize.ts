/** Title/description in the viewer's language when the organizer provided one. */
export function localized<T extends { title: string; content_locale: string; translations: unknown; description_html?: string }>(e: T, locale: string) {
  if (locale === e.content_locale) return { title: e.title, description_html: e.description_html ?? "", translated: false };
  const tr = ((e.translations ?? {}) as Record<string, { title?: string; description_html?: string }>)[locale];
  if (!tr?.title) return { title: e.title, description_html: e.description_html ?? "", translated: false };
  return { title: tr.title, description_html: tr.description_html || e.description_html || "", translated: true };
}
