import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Clock, QrCode } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { getPublicEvent } from "@/features/public/event";
import { displayName, getCurrentUser } from "@/lib/auth/session";
import { brandAttrs } from "@/lib/brand";
import { publicEnv } from "@/lib/env.public";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyVenueToken } from "@/lib/venue-token";
import { VenueCheckinForm } from "./venue-checkin-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("venueCheckin");
  return { title: t("title"), robots: { index: false } };
}

/** Opened by scanning the rotating QR on the projector at the venue. */
export default async function VenueCheckinPage({ params, searchParams }: PageProps<"/e/[slug]/checkin">) {
  const { slug } = await params;
  const { t: token } = await searchParams;
  const event = await getPublicEvent(slug);
  if (!event) notFound();
  const t = await getTranslations("venueCheckin");

  const { data: secretRow } = await createAdminClient().from("events").select("checkin_method, venue_qr_secrets(secret)").eq("id", event.id).single();
  const secret = secretRow?.venue_qr_secrets?.secret;
  const state =
    typeof token !== "string" || !secret || secretRow?.checkin_method === "ticket"
      ? "invalid"
      : verifyVenueToken(Buffer.from(String(secret).replace(/^\\x/, ""), "hex"), event.id, token);

  const wrap = (node: React.ReactNode) => (
    <div className="mx-auto w-full max-w-md px-4 py-10" {...brandAttrs(event.org.primary_color)}>{node}</div>
  );
  if (state === "expired") return wrap(<EmptyState heading="h1" icon={Clock} title={t("expiredTitle")} body={t("expiredBody")} />);
  if (state !== "ok") return wrap(<EmptyState heading="h1" icon={QrCode} title={t("invalidTitle")} body={t("invalidBody")} />);

  const user = await getCurrentUser();
  return wrap(
    <VenueCheckinForm
      slug={event.slug}
      venueToken={token as string}
      eventTitle={event.title}
      orgName={event.org.name}
      user={user ? { name: displayName(user), email: user.email } : null}
      allowWalkIns={event.allow_walk_ins}
      membersOnly={event.registration_mode === "members_only"}
      turnstileSiteKey={publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
    />,
  );
}
