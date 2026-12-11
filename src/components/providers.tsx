"use client";

import { ThemeProvider } from "next-themes";
import { z } from "zod";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

// Zod 4 probes `new Function()` to speed up validation, which our CSP blocks
// (no 'unsafe-eval'). Turning JIT off skips the probe; forms are small, so the
// speed difference is invisible.
z.config({ jitless: true });

export function Providers({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
      <TooltipProvider delayDuration={300}>
        {children}
        <Toaster richColors position="top-center" />
      </TooltipProvider>
    </ThemeProvider>
  );
}
