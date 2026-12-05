import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { t } from "../messages/t.ts";
import type { WarningEntry } from "../warnings/types.ts";
import { AddSwitchButton } from "./AddSwitch.tsx";
import type { CardDevice } from "./cards.ts";

/** The two switch-link Warnings, which a card counts in one note instead of listing. */
export const SWITCH_RULES: ReadonlySet<string> = new Set(["light-not-switched", "switch-gang-unlinked"]);

/**
 * A lights card's switch note (PRD #172 story 18): "2 lights have no switch · Link switches",
 * "1 switch gang turns on no light · Link switches", then Add switch for those lights (a switch in
 * each room), or "or pick one" to add one light's switch.
 */
export function SwitchNote({
  entries,
  devices,
  onLinks,
  className,
}: {
  /** The card's switch-link Warnings. */
  entries: readonly WarningEntry[];
  devices: readonly CardDevice[];
  /** Opens the Circuit edit dialog on its Switch links tab. */
  onLinks: () => void;
  className?: string;
}) {
  const [pickOne, setPickOne] = useState(false);
  const unswitchedIds = new Set(
    entries.filter((e) => e.warning.ruleId === "light-not-switched").map((e) => e.warning.objectIds[0]),
  );
  const unswitched = devices.filter((d) => unswitchedIds.has(d.device.id));
  const unlinked = entries.filter((e) => e.warning.ruleId === "switch-gang-unlinked").length;
  const rooms = new Set(unswitched.map((d) => d.device.spaceId)).size;
  const rows = [
    unswitched.length > 0 &&
      (unswitched.length === 1
        ? t("circuits.unswitchedOne")
        : t("circuits.unswitched", { count: unswitched.length })),
    unlinked > 0 &&
      (unlinked === 1 ? t("circuits.unlinkedOne") : t("circuits.unlinked", { count: unlinked })),
  ].filter((r): r is string => r !== false);
  if (rows.length === 0) return null;
  return (
    <div
      role="note"
      className={cn("flex flex-col gap-1 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20", className)}
    >
      {rows.map((text) => (
        <div key={text} className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-warning-foreground">
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3.5 shrink-0 text-warning" />
            {text}
          </span>
          <button
            type="button"
            className="shrink-0 font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
            onClick={onLinks}
          >
            {t("circuits.linkSwitches")}
          </button>
        </div>
      ))}
      {unswitched.length > 0 && (
        <div className="mt-1 flex flex-col border-t border-warning/25 pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <AddSwitchButton
              lightIds={unswitched.map((d) => d.device.id)}
              label={rooms > 1 ? t("addSwitch.eachRoom", { count: rooms }) : t("addSwitch.button")}
              className="-ml-1.5 hover:bg-warning/25"
            />
            {unswitched.length > 1 && (
              <button
                type="button"
                className="shrink-0 text-xs text-warning-foreground underline decoration-warning-foreground/30 underline-offset-[3px] hover:decoration-warning-foreground"
                aria-expanded={pickOne}
                onClick={() => setPickOne((v) => !v)}
              >
                {pickOne ? t("circuits.pickHide") : t("circuits.pickOne")}
              </button>
            )}
          </div>
          {pickOne && (
            <ul className="m-0 flex list-none flex-col p-0">
              {unswitched.map((d) => {
                const name = t("circuits.roomDevice", {
                  room: d.roomName,
                  device: d.type.name.toLowerCase(),
                });
                return (
                  <li key={d.device.id} className="flex min-h-7 items-center gap-2">
                    <DeviceGlyph type={d.type} className="size-4 text-warning-foreground" />
                    <span className="min-w-0 flex-1 truncate text-warning-foreground">{name}</span>
                    <AddSwitchButton
                      lightIds={[d.device.id]}
                      ariaLabel={t("addSwitch.addFor", { light: name })}
                      className="-mr-1.5 hover:bg-warning/25"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
