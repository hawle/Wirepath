import { ArrowDown01Icon, Home01Icon, Layers01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { levelsByElevation } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Toggle } from "@/components/ui/toggle";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { ISO_CORNERS, useView3d, view3dStore, type IsoCorner } from "./view3dStore.ts";

const isoTitle = (corner: IsoCorner) => t("view3d.isoTitle", { corner: t(`view3d.iso.${corner}Name`) });

/** ISO ▾: the button repeats the last isometric view chosen; its menu holds SW / SE / NE / NW. */
function IsoButton() {
  const iso = useView3d((s) => s.iso);
  const { isoView } = view3dStore.getState();
  return (
    <>
      <Tip text={isoTitle(iso)}>
        <Button variant="outline" onClick={() => isoView(iso)}>
          {t("view3d.iso")} <span className="text-muted-foreground">{t(`view3d.iso.${iso}`)}</span>
        </Button>
      </Tip>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" className="w-6" aria-label={t("view3d.isoMenu")} />}
        >
          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48" aria-label={t("view3d.isoMenu")}>
          <DropdownMenuRadioGroup value={iso} onValueChange={(v) => isoView(v as IsoCorner)}>
            {ISO_CORNERS.map((corner) => (
              <DropdownMenuRadioItem key={corner} value={corner} closeOnClick>
                <span className="w-7 font-semibold">{t(`view3d.iso.${corner}`)}</span>
                <span className="text-muted-foreground">{t(`view3d.iso.${corner}Name`)}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** The 3D pane's header: ISO ▾ / Top / Front, an animated camera move (instant under reduced motion). */
export function Header3D() {
  const { preset } = view3dStore.getState();
  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b bg-background px-2 py-1"
      role="toolbar"
      aria-label={t("view3d.cameraToolbar")}
    >
      <ButtonGroup>
        <IsoButton />
        <Tip text={t("view3d.topTitle")}>
          <Button variant="outline" onClick={() => preset("top")}>
            {t("view3d.top")}
          </Button>
        </Tip>
        <Tip text={t("view3d.frontTitle")}>
          <Button variant="outline" onClick={() => preset("front")}>
            {t("view3d.front")}
          </Button>
        </Tip>
      </ButtonGroup>
    </div>
  );
}

/** Show Levels up to … (3D): independent of the 2D active Level and of Floor / Attic mode. */
export function LevelsUpTo() {
  const plan = useSession((s) => s.plan);
  const upTo = useView3d((s) => s.upTo);
  const sorted = plan === null ? [] : levelsByElevation(plan);
  // A removed Level reads as All (the scene does the same).
  const value = sorted.some((l) => l.id === upTo) ? upTo! : "";
  return (
    <label className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
      {t("view3d.showLevels")}
      <NativeSelect value={value} onChange={(e) => view3dStore.getState().setUpTo(e.target.value || null)}>
        <NativeSelectOption value="">{t("view3d.allLevels")}</NativeSelectOption>
        {sorted.map((l) => (
          <NativeSelectOption key={l.id} value={l.id}>
            {l.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

/**
 * Attic areas (2D and 3D): hides or shows the Trunk, Avoid and Keep-out areas; routing is
 * unchanged. Hiding also ends the selection of an area, which can no longer be seen.
 */
export function AtticAreasToggle() {
  const on = useView3d((s) => s.atticAreas);
  return (
    <Tip text={t("view3d.atticAreasTitle")}>
      <Toggle
        variant="outline"
        pressed={on}
        onPressedChange={(pressed) => {
          view3dStore.getState().setAtticAreas(pressed);
          const { selection, select } = sessionStore.getState();
          if (!pressed && selection.some((i) => i.kind === "attic-area"))
            select(selection.filter((i) => i.kind !== "attic-area"));
        }}
      >
        <HugeiconsIcon icon={Layers01Icon} strokeWidth={2} />
        {t("view3d.atticAreas")}
      </Toggle>
    </Tip>
  );
}

/** Roof (3D): independent of everything else in the bottom drawer. */
export function RoofToggle() {
  const roof = useView3d((s) => s.roof);
  return (
    <Tip text={t("view3d.roofTitle")}>
      <Toggle
        variant="outline"
        pressed={roof}
        onPressedChange={(pressed) => view3dStore.getState().setRoof(pressed)}
      >
        <HugeiconsIcon icon={Home01Icon} strokeWidth={2} />
        {t("view3d.roof")}
      </Toggle>
    </Tip>
  );
}
