"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type Counts = { confirmed: number; waitlist: number; checkedIn: number; capacity: number | null };

/**
 * Live registered / waitlisted / checked-in numbers via Supabase Realtime.
 * The counters live on the event row (kept up to date by DB triggers), so one
 * subscription to that row is enough; RLS still applies to the subscriber.
 */
export function useLiveCounts(eventId: string, initial: Counts) {
  const [counts, setCounts] = useState(initial);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`event-counts-${eventId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "events", filter: `id=eq.${eventId}` }, (payload) => {
        const e = payload.new as { confirmed_count: number; waitlist_count: number; checked_in_count: number; capacity: number | null };
        setCounts({ confirmed: e.confirmed_count, waitlist: e.waitlist_count, checkedIn: e.checked_in_count, capacity: e.capacity });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [eventId]);

  return [counts, setCounts] as const;
}
