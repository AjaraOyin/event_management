import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
// Next 16 blocks optimizing images from local IPs (SSRF protection). Allow it
// only when Supabase itself runs locally (development); never in production.
const supabaseIsLocal = ["127.0.0.1", "localhost"].includes(supabaseUrl.hostname);

const nextConfig: NextConfig = {
  // Cache Components are off on purpose: nearly every page reads the session
  // or the locale cookie, so the static-shell model adds friction without much
  // gain here. See docs/PLAN.md (D16). Revisit when upgrading to Next 17.
  cacheComponents: false,
  images: {
    dangerouslyAllowLocalIP: supabaseIsLocal,
    remotePatterns: [
      {
        protocol: supabaseUrl.protocol.replace(":", "") as "http" | "https",
        hostname: supabaseUrl.hostname,
        port: supabaseUrl.port,
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
