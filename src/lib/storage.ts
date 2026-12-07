import { publicEnv } from "@/lib/env.public";

/** Public URL of a file in one of our public Storage buckets. */
export function publicStorageUrl(bucket: "event-covers" | "org-assets" | "flyers", path: string | null | undefined) {
  if (!path) return null;
  return `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export const coverUrl = (path: string | null | undefined) => publicStorageUrl("event-covers", path);
