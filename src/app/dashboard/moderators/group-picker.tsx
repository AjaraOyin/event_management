"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

/** Checkbox list of groups (clubs). */
export function GroupPicker({
  groups,
  value,
  onChange,
  idPrefix,
}: {
  groups: { id: string; name: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
  idPrefix: string;
}) {
  return (
    <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
      {groups.map((g) => {
        const id = `${idPrefix}-${g.id}`;
        const checked = value.includes(g.id);
        return (
          <Label key={g.id} htmlFor={id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 font-normal hover:bg-muted">
            <Checkbox
              id={id}
              checked={checked}
              onCheckedChange={(c) => onChange(c ? [...value, g.id] : value.filter((v) => v !== g.id))}
            />
            {g.name}
          </Label>
        );
      })}
    </div>
  );
}
