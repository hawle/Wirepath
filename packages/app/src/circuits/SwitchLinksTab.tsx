import { switchLinks, type Plan } from "@wirepath/engine";
import { Alert02Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { t } from "../messages/t.ts";
import { AddSwitchButton } from "./AddSwitch.tsx";
import { addedSentence, showOnPlan, type Placed } from "./addSwitch.ts";

type Device = Plan["devices"][number];
type Links = Readonly<Record<string, readonly string[]>>;

/** What the grid calls a device: its type name, numbered within its room when there are several. */
function names(plan: Plan): Map<string, string> {
  const out = new Map<string, string>();
  const typeName = (d: Device) => plan.catalog.deviceTypes.find((x) => x.id === d.type)?.name ?? "";
  const kinds = new Map<string, Device[]>();
  for (const d of plan.devices)
    kinds.set(`${d.spaceId}|${d.type}`, [...(kinds.get(`${d.spaceId}|${d.type}`) ?? []), d]);
  for (const same of kinds.values())
    same.forEach((d, i) => out.set(d.id, same.length === 1 ? typeName(d) : `${typeName(d)} ${i + 1}`));
  return out;
}

/**
 * The Circuit edit dialog's Switch links tab (PRD #172 story 16): switches down, the picked lights
 * across; tick where a gang turns a light on, in any room. Ticks go into the draft (`links`) and
 * Save pins them. A light no switch turns on gets Add switch, which goes on the plan at once.
 */
export function SwitchLinksTab({
  plan,
  picked,
  links,
  onLinks,
}: {
  plan: Plan;
  /** The lights picked in Devices. */
  picked: ReadonlySet<string>;
  /** The gangs the user ticked so far (the rest turn on what they do now). */
  links: Links;
  onLinks: (links: Links) => void;
}) {
  const [added, setAdded] = useState<Placed[]>([]);
  const now = switchLinks(plan);
  const linkOf = (key: string) => links[key] ?? now.get(key)?.lightIds ?? [];
  const named = names(plan);
  const device = (id: string) => plan.devices.find((d) => d.id === id);
  const typeOf = (d: Device) => plan.catalog.deviceTypes.find((x) => x.id === d.type)!;
  const roomName = (d: Device) => plan.spaces.find((s) => s.id === d.spaceId)?.name ?? "";

  // Columns: the picked lights, room by room in plan order.
  const roomRank = new Map<string, number>();
  for (const d of plan.devices)
    if (picked.has(d.id) && !roomRank.has(d.spaceId)) roomRank.set(d.spaceId, roomRank.size);
  const lights = plan.devices
    .filter((d) => picked.has(d.id))
    .sort((a, b) => roomRank.get(a.spaceId)! - roomRank.get(b.spaceId)!);
  const column = (key: string) =>
    Math.min(
      99,
      ...linkOf(key)
        .map((id) => lights.findIndex((l) => l.id === id))
        .filter((i) => i >= 0),
    );
  // Rows: the gangs of switches in those rooms, or turning on one of those lights; ticks run down the diagonal.
  const gangs = [...now.keys()]
    .map((key) => {
      const at = key.lastIndexOf(":");
      return { key, sw: device(key.slice(0, at))!, gang: Number(key.slice(at + 1)) };
    })
    .filter((g) => roomRank.has(g.sw.spaceId) || linkOf(g.key).some((id) => picked.has(id)))
    .sort(
      (a, b) =>
        column(a.key) - column(b.key) ||
        (roomRank.get(a.sw.spaceId) ?? 99) - (roomRank.get(b.sw.spaceId) ?? 99) ||
        a.key.localeCompare(b.key),
    );
  const switched = (id: string) => gangs.some((g) => linkOf(g.key).includes(id));
  const unswitched = lights.filter((l) => !switched(l.id));
  const unswitchedRooms = new Set(unswitched.map((l) => l.spaceId)).size;
  const onAdded = (placed: Placed[]) => placed.length > 0 && setAdded(placed);
  const addAll = (
    <AddSwitchButton
      lightIds={unswitched.map((l) => l.id)}
      label={
        unswitchedRooms === 1 ? t("addSwitch.button") : t("addSwitch.eachRoom", { count: unswitchedRooms })
      }
      toast={false}
      onAdded={onAdded}
      className="h-7 border bg-background px-2.5 text-[13px] shadow-xs hover:bg-muted"
    />
  );
  const note =
    added.length === 0 ? null : (
      <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-foreground/80">
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-3.5 text-primary" />
        {addedSentence(added)}
        <span className="text-muted-foreground" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          className="font-semibold underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
          onClick={() => showOnPlan(added.map((p) => p.deviceId))}
        >
          {t("addSwitch.showOnPlan")}
        </button>
        <span className="w-full pl-5.5 text-xs leading-4 text-muted-foreground">
          {t(added.length === 1 ? "addSwitch.undoOne" : "addSwitch.undoMany")}
        </span>
      </p>
    );
  const lightName = (l: Device) =>
    t("circuits.roomDevice", { room: roomName(l), device: named.get(l.id)!.toLowerCase() });
  const switchName = (g: (typeof gangs)[number]) => {
    const base = t("circuits.roomDevice", {
      room: roomName(g.sw),
      device: named.get(g.sw.id)!.toLowerCase(),
    });
    return (g.sw.gangs ?? typeOf(g.sw).gangs) > 1
      ? t("circuits.links.gang", { switch: base, gang: g.gang })
      : base;
  };

  return (
    <div className="flex flex-col gap-3 px-5 pt-4 pb-5">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-semibold">{t("circuits.links.title")}</h3>
        <p className="text-muted-foreground">{t("circuits.links.hint")}</p>
      </div>
      {lights.length === 0 ? (
        <p className="text-muted-foreground">{t("circuits.links.pickFirst")}</p>
      ) : gangs.length === 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20">
            <span className="text-warning-foreground">{t("circuits.links.noSwitch")}</span>
            {addAll}
          </div>
          {note}
        </>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full caption-bottom text-[13px]">
              <thead>
                <tr className="border-b">
                  <th className="sticky left-0 z-10 h-10 bg-background px-2 text-left font-medium">
                    {t("circuits.links.switch")}
                  </th>
                  {lights.map((l) => (
                    <th
                      key={l.id}
                      className={cn(
                        "h-auto px-1.5 text-center text-xs font-medium",
                        !switched(l.id) && "bg-warning/10",
                      )}
                    >
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="flex w-[4.75rem] flex-col items-center gap-0.5 py-1.5 leading-4 whitespace-nowrap" />
                          }
                        >
                          <span className="max-w-full truncate font-semibold text-foreground">
                            {roomName(l)}
                          </span>
                          <span
                            className={cn(
                              "inline-flex max-w-full items-center gap-1 font-normal text-muted-foreground",
                              !switched(l.id) && "text-warning-foreground",
                            )}
                          >
                            <DeviceGlyph type={typeOf(l)} className="size-3.5" />
                            <span className="truncate">{named.get(l.id)}</span>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{lightName(l)}</TooltipContent>
                      </Tooltip>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gangs.map((g) => {
                  const on = linkOf(g.key);
                  return (
                    <tr key={g.key} className="border-b last:border-b-0">
                      <td className="sticky left-0 z-10 bg-background p-2">
                        <span className="flex items-center gap-2">
                          <DeviceGlyph type={typeOf(g.sw)} gangs={g.sw.gangs} className="size-[18px]" />
                          <span className="flex flex-col leading-tight">
                            <span>{switchName(g)}</span>
                            {on.length === 0 && (
                              <span className="text-xs text-warning-foreground">
                                {t("circuits.links.nothing")}
                              </span>
                            )}
                          </span>
                        </span>
                      </td>
                      {lights.map((l) => (
                        <td key={l.id} className={cn("px-1 text-center", !switched(l.id) && "bg-warning/10")}>
                          <span className="inline-flex justify-center">
                            <Checkbox
                              aria-label={t("circuits.links.tick", {
                                switch: switchName(g),
                                light: lightName(l),
                              })}
                              checked={on.includes(l.id)}
                              onCheckedChange={() =>
                                onLinks({
                                  ...links,
                                  [g.key]: on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id],
                                })
                              }
                            />
                          </span>
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {unswitched.length > 0 && (
                  <tr>
                    <td className="sticky left-0 z-10 bg-background p-2 text-xs text-muted-foreground">
                      {t("circuits.links.noSwitchYet")}
                    </td>
                    {lights.map((l) => (
                      <td
                        key={l.id}
                        className={cn("px-1 py-1 text-center", !switched(l.id) && "bg-warning/10")}
                      >
                        {!switched(l.id) && (
                          <AddSwitchButton
                            lightIds={[l.id]}
                            label={t("addSwitch.add")}
                            ariaLabel={t("addSwitch.addFor", { light: lightName(l) })}
                            toast={false}
                            onAdded={onAdded}
                            className="h-6 border border-warning/40 bg-background px-2 text-warning-foreground hover:bg-warning/15"
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {unswitched.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20">
              <span className="flex items-center gap-2 text-warning-foreground">
                <HugeiconsIcon
                  icon={Alert02Icon}
                  strokeWidth={2}
                  className="size-3.5 shrink-0 text-warning"
                />
                {unswitched.length === 1
                  ? t("circuits.links.unswitchedOne")
                  : t("circuits.links.unswitched", { count: unswitched.length })}{" "}
                {t("circuits.links.tickOrAdd")}
              </span>
              {addAll}
            </div>
          )}
          {note}
        </>
      )}
    </div>
  );
}
