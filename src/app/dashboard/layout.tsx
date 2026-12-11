import Link from "next/link";
import { cookies } from "next/headers";
import { ExternalLink, Sparkles } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { Logo } from "@/components/brand/logo";
import { OrgAvatar } from "@/components/org-avatar";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { SkipLink } from "@/components/layout/skip-link";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { NavLinks, type NavItem } from "@/components/dashboard/nav-links";
import { OrgSwitcher } from "@/components/dashboard/org-switcher";
import { QuotaBanner } from "@/components/dashboard/quota-banner";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { displayName, requireUser } from "@/lib/auth/session";
import { brandAttrs } from "@/lib/brand";
import { getOrgContext, groupLabel } from "@/lib/org/context";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const user = await requireUser("/dashboard");
  const ctx = await getOrgContext();
  const t = await getTranslations("dashboard");

  // Signed in but not staff anywhere: friendly page, no sidebar
  if (!ctx) {
    // No organization yet. Platform owners still need the dashboard, to create
    // the first one; everyone else gets a friendly "not staff" page.
    return (
      <div className="flex min-h-svh flex-col">
        <header className="flex h-16 items-center gap-2 border-b px-4 sm:px-6">
          <Link href="/"><Logo /></Link>
          {user.isPlatformAdmin ? (
            <Button asChild variant="ghost" size="sm" className="ml-4">
              <Link href="/dashboard/platform">{(await getTranslations("dashboard.nav"))("platform")}</Link>
            </Button>
          ) : null}
          <div className="ml-auto flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
            <UserMenu name={displayName(user)} email={user.email} avatarUrl={user.avatarUrl} isStaff={user.isPlatformAdmin} />
          </div>
        </header>
        {user.isPlatformAdmin ? (
          <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">{children}</main>
        ) : (
          <main id="main" className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
            <EmptyState
              heading="h1"
              icon={Sparkles}
              title={t("notStaffTitle")}
              body={t("notStaffBody")}
              action={<Button asChild><Link href="/">{t("browseEvents")}</Link></Button>}
            />
          </main>
        )}
      </div>
    );
  }

  const locale = await getLocale();
  const nav = await getTranslations("dashboard.nav");
  const isAdmin = ctx.role === "admin";
  const items: NavItem[] = [
    { href: "/dashboard", label: nav("overview"), icon: "overview", exact: true },
    { href: "/dashboard/events", label: nav("events"), icon: "events" },
    ...(isAdmin
      ? ([
          { href: "/dashboard/analytics", label: nav("analytics"), icon: "analytics" },
          { href: "/dashboard/groups", label: groupLabel(ctx.org, locale), icon: "groups" },
          { href: "/dashboard/moderators", label: nav("team"), icon: "team" },
          { href: "/dashboard/audit", label: nav("audit"), icon: "audit" },
          { href: "/dashboard/settings", label: nav("settings"), icon: "settings" },
        ] satisfies NavItem[])
      : []),
  ];
  const platformItems: NavItem[] = user.isPlatformAdmin
    ? [{ href: "/dashboard/platform", label: nav("platform"), icon: "platform" }]
    : [];

  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false";

  return (
    <SidebarProvider defaultOpen={sidebarOpen} {...brandAttrs(ctx.org.primary_color)}>
      <SkipLink />
      <Sidebar collapsible="icon" label={nav("sidebar")}>
        <nav aria-label={nav("sidebar")} className="flex size-full min-h-0 flex-col">
        <SidebarHeader>
          <OrgSwitcher
            orgs={ctx.orgs}
            activeId={ctx.org.id}
            logo={<OrgAvatar name={ctx.org.name} logoUrl={ctx.org.logo_url} color={ctx.org.primary_color} className="size-8 rounded-lg text-xs" />}
          />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>{nav("manage")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <NavLinks items={items} />
            </SidebarGroupContent>
          </SidebarGroup>
          {platformItems.length ? (
            <SidebarGroup>
              <SidebarGroupLabel>{nav("platformSection")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <NavLinks items={platformItems} />
              </SidebarGroupContent>
            </SidebarGroup>
          ) : null}
        </SidebarContent>
        <SidebarFooter>
          <Link href="/" className="px-2 py-1.5 opacity-80 transition hover:opacity-100 group-data-[collapsible=icon]:hidden">
            <Logo className="text-sm [&_svg]:size-5" />
          </Link>
        </SidebarFooter>
        </nav>
        <SidebarRail />
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur sm:px-4">
          <SidebarTrigger aria-label={nav("toggleSidebar")} />
          <div className="ml-auto flex items-center gap-1">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href={`/o/${ctx.org.slug}`} target="_blank">
                {nav("publicPage")} <ExternalLink className="size-3.5" />
              </Link>
            </Button>
            <LocaleSwitcher />
            <ThemeToggle />
            <UserMenu name={displayName(user)} email={user.email} avatarUrl={user.avatarUrl} isStaff />
          </div>
        </header>
        {isAdmin ? <QuotaBanner /> : null}
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
