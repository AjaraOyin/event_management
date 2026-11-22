import Image from "next/image";
import { cn } from "@/lib/utils";

/** Org logo, or its initials on the org's brand color. */
export function OrgAvatar({
  name,
  logoUrl,
  color,
  className,
}: {
  name: string;
  logoUrl: string | null;
  color: string;
  className?: string;
}) {
  if (logoUrl) {
    return (
      <Image src={logoUrl} alt="" width={48} height={48} className={cn("size-12 rounded-xl object-cover", className)} />
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white", className)}
      style={{ backgroundColor: color }}
    >
      {initials}
    </span>
  );
}
