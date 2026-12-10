import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getManagedEvent } from "@/features/events/access";
import { flyerFacts } from "@/features/flyers/facts";
import { flyerFontVariables } from "@/features/flyers/fonts";
import { defaultContent, flyerSaveSchema, type FlyerSave } from "@/features/flyers/model";
import { serverEnv } from "@/lib/env.server";
import { requireStaff } from "@/lib/org/context";
import { publicStorageUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { EventTabs } from "../event-tabs";
import { FlyerEditor } from "./flyer-editor";
import { SavedFlyers } from "./saved-flyers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventTabs");
  return { title: t("flyer") };
}

export default async function FlyerPage({ params, searchParams }: PageProps<"/dashboard/events/[id]/flyer">) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaff(`/dashboard/events/${id}/flyer`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { ctx, event } = managed;

  const supabase = await createClient();
  const [factsEn, factsFr, { data: flyers }] = await Promise.all([
    flyerFacts(ctx, event, "en"),
    flyerFacts(ctx, event, "fr"),
    supabase.from("flyers").select("id, template, format, locale, content, image_path, updated_at").eq("event_id", id).order("updated_at", { ascending: false }),
  ]);

  // ?flyer=<id> opens a saved flyer; otherwise start fresh in the event's language
  const openId = typeof sp.flyer === "string" ? sp.flyer : null;
  const saved = openId ? flyers?.find((f) => f.id === openId) : undefined;
  const parsed = saved ? flyerSaveSchema.safeParse(saved) : null;
  const initial: FlyerSave = parsed?.success
    ? parsed.data
    : { template: "bold", format: "square", locale: event.content_locale, content: defaultContent(event.content_locale === "en" ? factsEn.title : factsFr.title, ctx.org.primary_color) };

  const list = (flyers ?? []).map((f) => ({
    id: f.id,
    template: f.template,
    format: f.format,
    locale: f.locale,
    headline: (f.content as { headline?: string })?.headline ?? "",
    imageUrl: f.image_path ? `${publicStorageUrl("flyers", f.image_path)}?v=${encodeURIComponent(f.updated_at)}` : null,
    updatedAt: f.updated_at,
  }));

  return (
    <>
      <h1 className="mb-1 truncate text-2xl font-bold tracking-tight">{event.title}</h1>
      <EventTabs eventId={id} active="flyer" />
      <div className={flyerFontVariables}>
        <FlyerEditor
          key={saved?.id ?? "new"}
          eventId={id}
          flyerId={parsed?.success ? saved!.id : null}
          initial={initial}
          facts={{ en: factsEn, fr: factsFr }}
          slug={event.slug}
          aiEnabled={Boolean(serverEnv().GEMINI_API_KEY)}
          isPublic={event.status === "published" || event.status === "completed"}
        />
      </div>
      <SavedFlyers eventId={id} flyers={list} openId={parsed?.success ? saved!.id : null} now={new Date().toISOString()} />
    </>
  );
}
