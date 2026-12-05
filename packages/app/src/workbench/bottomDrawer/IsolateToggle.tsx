import { ArrowUp01Icon, Target02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Toggle } from "@/components/ui/toggle";
import { t } from "../../messages/t.ts";
import { endName } from "../../routing/routePick.ts";
import { useRouting } from "../../routing/routingStore.ts";
import { useSupplyPath } from "../../routing/useSupplyPath.ts";
import { useSession } from "../../session/store.ts";
import { Tip } from "../../ui/Tip.tsx";
import { isolateCandidate, isolatedRoom, supplyCandidate } from "../isolate.ts";
import { layoutStore, useLayout, type IsolateMode } from "../layoutStore.ts";

/**
 * Isolate: on the selected room, or the selected device's Supply path (the default for a device
 * with cables) or its room, as the ▴ menu says. In 2D everything else goes under a veil, in 3D the
 * camera frames it and the rest fades. Pressed again, the whole plan is back. The Supply path needs
 * Routes: with Routes off the option is disabled, and the tooltip says why.
 */
export function IsolateToggle() {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const target = useLayout((s) => s.isolate);
  const mode = useLayout((s) => s.isolateMode);
  const routesOn = useRouting((s) => s.routesOn);
  const supply = useSupplyPath();
  // Routes off ends an isolated Supply path (it is the Routes layer that shows it).
  const supplyTarget = target?.kind === "supply-path";
  useEffect(() => {
    if (supplyTarget && !routesOn) layoutStore.getState().setIsolate(null);
  }, [supplyTarget, routesOn]);
  if (plan === null) return null;
  const isolated = isolatedRoom(plan, target);
  const candidate = isolateCandidate(plan, selection);
  const device = supplyCandidate(plan, selection);
  const usePath = device !== undefined && mode === "supply-path";
  const active = isolated !== undefined || supply !== null;
  const name = (id: string) => endName(plan, id);
  const label =
    supply !== null
      ? t("isolate.supplyIsolated", { device: name(supply.deviceId) })
      : isolated !== undefined
        ? t("isolate.isolated", { room: isolated.name })
        : usePath
          ? t("isolate.supply", { device: name(device) })
          : candidate !== undefined
            ? t("isolate.room", { room: candidate.name })
            : t("isolate.label");
  const tip = active
    ? t("isolate.offTitle")
    : usePath
      ? t(routesOn ? "isolate.supplyTitle" : "isolate.supplyNeedsRoutes")
      : candidate !== undefined
        ? t("isolate.roomTitle", { room: candidate.name })
        : t("isolate.noneTitle");
  const { setIsolate, setIsolateMode } = layoutStore.getState();
  const start = () => {
    if (usePath) setIsolate({ kind: "supply-path", deviceId: device });
    else if (candidate !== undefined) setIsolate({ kind: "room", spaceId: candidate.id });
  };
  return (
    <ButtonGroup>
      <Tip text={tip}>
        {/* A disabled button gets no hover: the span keeps the tooltip. */}
        <span className="inline-flex">
          <Toggle
            variant="outline"
            pressed={active}
            disabled={!active && (usePath ? !routesOn : candidate === undefined)}
            onPressedChange={(on) => (on ? start() : setIsolate(null))}
          >
            <HugeiconsIcon icon={Target02Icon} strokeWidth={2} />
            {label}
          </Toggle>
        </span>
      </Tip>
      {device !== undefined && !active && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="outline" size="icon" className="w-6" aria-label={t("isolate.menu")} />}
          >
            <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-64" aria-label={t("isolate.menu")}>
            <DropdownMenuRadioGroup value={mode} onValueChange={(v) => setIsolateMode(v as IsolateMode)}>
              <DropdownMenuRadioItem value="supply-path" closeOnClick>
                {t("isolate.menuSupply")}{" "}
                <span className="text-muted-foreground">
                  {t("isolate.menuSupplyTo", { device: name(device) })}
                </span>
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="room" closeOnClick disabled={candidate === undefined}>
                {t("isolate.menuRoom")} <span className="text-muted-foreground">{candidate?.name ?? ""}</span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </ButtonGroup>
  );
}
