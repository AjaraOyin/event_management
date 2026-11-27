"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { switchOrg } from "@/lib/org/actions";

type Org = { id: string; name: string; role: "admin" | "moderator" };

export function OrgSwitcher({ orgs, activeId, logo }: { orgs: Org[]; activeId: string; logo: React.ReactNode }) {
  const t = useTranslations("dashboard");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const active = orgs.find((o) => o.id === activeId) ?? orgs[0];

  const content = (
    <>
      {logo}
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-semibold">{active.name}</span>
        <span className="truncate text-xs text-muted-foreground">{t(`role.${active.role}`)}</span>
      </div>
    </>
  );

  if (orgs.length < 2) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" className="pointer-events-none">{content}</SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" disabled={pending} aria-label={t("switchOrg")}>
              {content}
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel>{t("switchOrg")}</DropdownMenuLabel>
            {orgs.map((o) => (
              <DropdownMenuItem
                key={o.id}
                onSelect={() =>
                  startTransition(async () => {
                    await switchOrg(o.id);
                    router.refresh();
                  })
                }
              >
                <span className="flex-1 truncate">{o.name}</span>
                {o.id === active.id ? <Check className="size-4" /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
