import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { displayName, getCurrentUser, getStaffMemberships } from "@/lib/auth/session";
import { LocaleSwitcher } from "./locale-switcher";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

export async function SiteHeader() {
  const t = await getTranslations("nav");
  const user = await getCurrentUser();
  const memberships = user ? await getStaffMemberships() : [];
  const isStaff = memberships.length > 0 || Boolean(user?.isPlatformAdmin);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4">
          <Logo />
          <span className="sr-only"> ({t("home")})</span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 text-sm sm:flex" aria-label={t("mainNav")}>
          {isStaff ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard">{t("dashboard")}</Link>
            </Button>
          ) : null}
          {user ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/me">{t("myEvents")}</Link>
            </Button>
          ) : null}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <LocaleSwitcher />
          <ThemeToggle />
          {user ? (
            <UserMenu name={displayName(user)} email={user.email} avatarUrl={user.avatarUrl} isStaff={isStaff} />
          ) : (
            <Button asChild size="sm" className="ml-1">
              <Link href="/login">{t("signIn")}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
