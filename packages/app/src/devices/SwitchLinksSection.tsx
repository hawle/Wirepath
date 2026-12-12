import { Cursor01Icon, Unlink04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { switchGangs, switchLinks, toggleSwitchLink, type Plan } from "@wirepath/engine";
import { useEffect, useState } from "react";
import { Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { deviceNames } from "../circuits/deviceNames.ts";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import { Tip } from "../ui/Tip.tsx";
import { linkPick, useLinkPick } from "./linkPick.ts";

type Device = Plan["devices"][number];

/** The lights on a Level, room by room in plan order. */
function lightsByRoom(plan: Plan, levelId: string | undefined): { roomId: string; lights: Device[] }[] {
  const levelOf = (d: Device) => plan.spaces.find((s) => s.id === d.spaceId)?.levelId;
  const isLight = (d: Device) => plan.catalog.deviceTypes.find((x) => x.id === d.type)?.kind === "light";
  const rooms = new Map<string, Device[]>();
  for (const d of plan.devices)
    if (isLight(d) && levelOf(d) === levelId) rooms.set(d.spaceId, [...(rooms.get(d.spaceId) ?? []), d]);
  return [...rooms].map(([roomId, lights]) => ({ roomId, lights }));
}

/**
 * The Switch links of the one switch the Inspector edits: the gang chips (a switch of 2 or more
 * gangs; gang 1 first), the lights the chosen gang turns on, by type and room, each with Unlink,
 * Add light: the other lights of the switch's Level, by room, and Pick on plan: while it is on,
 * a click on a light on the plan or in 3D links or unlinks it (`linkPick.ts`), Done or Esc ends
 * it. Each change is one `setSwitchLink` (the gang's lights plus or less one), so one undo step,
 * and locks the link.
 */
export function SwitchLinksSection({ deviceId }: { deviceId: string }) {
  const plan = useSession((s) => s.plan);
  const applyEdit = useSession((s) => s.applyEdit);
  const [chosen, setChosen] = useState(1);
  const picking = useLinkPick((s) => s.picking?.deviceId === deviceId);
  const device = plan?.devices.find((d) => d.id === deviceId);
  const gangs = plan == null || device === undefined ? 1 : switchGangs(plan, device);
  const gang = Math.min(chosen, gangs);
  // Picking links to the gang on show.
  useEffect(() => {
    if (picking) linkPick.getState().start({ deviceId, gang });
  }, [picking, deviceId, gang]);
  // Another selection (or none) ends picking.
  useEffect(
    () => () => {
      if (linkPick.getState().picking?.deviceId === deviceId) linkPick.getState().stop();
    },
    [deviceId],
  );
  if (plan === null || device === undefined) return null;
  const lightIds = switchLinks(plan).get(`${deviceId}:${gang}`)?.lightIds ?? [];
  const names = deviceNames(plan);
  const roomName = (spaceId: string | undefined) => plan.spaces.find((s) => s.id === spaceId)?.name ?? "";
  const roomOf = (id: string) => roomName(plan.devices.find((d) => d.id === id)?.spaceId);
  const toggle = (lightId: string) =>
    toolStatus.getState().setRefusal(applyEdit(toggleSwitchLink(plan, deviceId, gang, lightId)));
  const levelId = plan.spaces.find((s) => s.id === device.spaceId)?.levelId;
  const addable = lightsByRoom(plan, levelId)
    .map(({ roomId, lights }) => ({ roomId, lights: lights.filter((l) => !lightIds.includes(l.id)) }))
    .filter(({ lights }) => lights.length > 0);

  return (
    <section aria-label={t("switchLinks.section")} className="flex flex-col gap-2 rounded-lg border p-2.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{t("switchLinks.section")}</h3>
        <Tip text={t(picking ? "switchLinks.pickDoneHint" : "switchLinks.pickHint")}>
          <Button
            variant={picking ? "default" : "outline"}
            size="sm"
            aria-pressed={picking}
            onClick={() => {
              if (picking) return linkPick.getState().stop();
              // Clicks on the plan go to the Select tool, which asks the picking first.
              if (sessionStore.getState().tool !== "select") sessionStore.setState({ tool: "select" });
              linkPick.getState().start({ deviceId, gang });
            }}
          >
            <HugeiconsIcon icon={Cursor01Icon} strokeWidth={2} />
            {t(picking ? "switchLinks.pickDone" : "switchLinks.pick")}
          </Button>
        </Tip>
      </div>
      {gangs > 1 && (
        <ToggleGroup
          aria-label={t("switchLinks.gangs")}
          variant="outline"
          size="sm"
          spacing={0}
          className="w-full"
          value={[String(gang)]}
          onValueChange={(next) => {
            const picked = next.find((v) => v !== String(gang));
            if (picked !== undefined) setChosen(Number(picked));
          }}
        >
          {Array.from({ length: gangs }, (_, i) => (
            <ToggleGroupItem key={i} value={String(i + 1)} className="flex-1">
              {t("switchLinks.gang", { gang: i + 1 })}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {lightIds.length === 0 ? (
        <p className="m-0 text-warning-foreground">
          {gangs > 1 ? t("switchLinks.noneOfGang", { gang }) : t("switchLinks.none")}
        </p>
      ) : (
        <ul
          className="m-0 flex list-none flex-col gap-0.5 p-0"
          aria-label={gangs > 1 ? t("switchLinks.lightsOfGang", { gang }) : t("switchLinks.lights")}
        >
          {lightIds.map((id) => {
            const light = t("switchLinks.light", { light: names.get(id) ?? id, room: roomOf(id) });
            return (
              <li key={id} className="flex min-h-7 items-center gap-2">
                <span className="min-w-0 truncate">{names.get(id)}</span>
                <Muted className="min-w-0 flex-1 truncate">{roomOf(id)}</Muted>
                <Tip text={t("switchLinks.unlinkHint")}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("switchLinks.unlink", { light })}
                    onClick={() => toggle(id)}
                  >
                    <HugeiconsIcon icon={Unlink04Icon} strokeWidth={2} />
                  </Button>
                </Tip>
              </li>
            );
          })}
        </ul>
      )}
      {addable.length > 0 && (
        <NativeSelect
          size="sm"
          className="w-full"
          aria-label={t("switchLinks.add")}
          value=""
          onChange={(e) => {
            if (e.target.value !== "") toggle(e.target.value);
          }}
        >
          <NativeSelectOption value="" disabled>
            {t("switchLinks.addPlaceholder")}
          </NativeSelectOption>
          {addable.map(({ roomId, lights }) => (
            <NativeSelectOptGroup key={roomId} label={roomName(roomId)}>
              {lights.map((l) => (
                <NativeSelectOption key={l.id} value={l.id}>
                  {names.get(l.id)}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          ))}
        </NativeSelect>
      )}
    </section>
  );
}
