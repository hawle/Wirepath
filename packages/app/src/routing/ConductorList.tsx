import type { Conductor } from "@wirepath/engine";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { colourText, roleText } from "../ui/conductorText.ts";
import { ConductorSwatch } from "../ui/ConductorSwatch.tsx";

/**
 * A cable's Conductors (#262, PRD #256 stories 7 and 10): one row per core with its colour and
 * role, Spare cores last and muted. Single cores list one wire per role.
 */
export function ConductorList({ conductors }: { conductors: readonly Conductor[] }) {
  return (
    <ul aria-label={t("conductor.list")} className="flex flex-col gap-0.5 text-xs">
      {conductors.map((c) => (
        <li
          key={c.id}
          data-conductor={c.role ?? "spare"}
          className={cn("flex items-center gap-1.5", c.spare && "text-muted-foreground")}
        >
          <ConductorSwatch colour={c.colour} mark={c.mark} />
          <span className="font-medium">{roleText(c)}</span>{" "}
          <span className="text-muted-foreground">{colourText(c)}</span>
        </li>
      ))}
    </ul>
  );
}
