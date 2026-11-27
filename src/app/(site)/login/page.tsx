import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { publicEnv } from "@/lib/env.public";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("signIn"), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);

  if (await getCurrentUser()) redirect(next);

  const t = await getTranslations("login");
  const isDev = process.env.NODE_ENV === "development";

  return (
    <div className="flex flex-1 items-start justify-center px-4 py-12 sm:items-center sm:py-20">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo className="mb-6 text-xl" />
          <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <LoginForm
          next={next}
          initialError={params.error === "link" ? "linkExpired" : null}
          defaultEmail={typeof params.email === "string" ? params.email.slice(0, 254) : ""}
          googleEnabled={publicEnv.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true"}
        />
        {isDev ? (
          <p className="mt-6 rounded-lg bg-muted px-3 py-2 text-center text-xs text-muted-foreground">
            {t("devHint", { url: "http://127.0.0.1:54324" })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
