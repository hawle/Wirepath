import { useState } from "react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { levelsByElevation } from "@wirepath/engine";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BINDINGS, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { useView3d, view3dStore, type Preset } from "./view3dStore.ts";

const keysOf = (id: string) =>
  displayKeys(
    BINDINGS.find((b) => b.id === id)!,
    currentPlatform(),
  );

/** 2D and 3D in the top bar. Turning off the last panel on switches to the other. */
export function PanelToggles() {
  const show2d = useView3d((s) => s.show2d);
  const show3d = useView3d((s) => s.show3d);
  const { toggle } = view3dStore.getState();
  const item = "px-3 text-muted-foreground aria-pressed:text-foreground";
  return (
    <ToggleGroup
      multiple
      spacing={1}
      aria-label={t("panels.label")}
      value={[...(show2d ? ["2d"] : []), ...(show3d ? ["3d"] : [])]}
      onValueChange={(value) => toggle(value.includes("2d") !== show2d ? "2d" : "3d")}
      className="rounded-lg border p-0.5"
    >
      <ToggleGroupItem
        value="2d"
        className={item}
        aria-keyshortcuts={keysOf("panel.toggle2d")}
        title={`${t("panels.2dTitle")} (${keysOf("panel.toggle2d")})`}
      >
        {t("panels.2d")}
      </ToggleGroupItem>
      <ToggleGroupItem
        value="3d"
        className={item}
        aria-keyshortcuts={keysOf("panel.toggle3d")}
        title={`${t("panels.3dTitle")} (${keysOf("panel.toggle3d")})`}
      >
        {t("panels.3d")}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

const PRESETS: readonly [Preset, "view3d.top" | "view3d.front"][] = [
  ["top", "view3d.top"],
  ["front", "view3d.front"],
];

/** PROTOTYPE #162: the ISO split button's views. */
const ISO_VIEWS: readonly { preset: Preset; label: string; hint: string }[] = [
  { preset: "oblique", label: "ISO", hint: "Isometric (default)" },
  { preset: "sw", label: "SW", hint: "South-west isometric" },
  { preset: "se", label: "SE", hint: "South-east isometric" },
  { preset: "ne", label: "NE", hint: "North-east isometric" },
  { preset: "nw", label: "NW", hint: "North-west isometric" },
];
let lastIso: Preset = "oblique";

/** ISO with SW / SE / NE / NW in its menu: the button repeats the last one chosen. */
function IsoButton() {
  const [iso, setIso] = useState<Preset>(lastIso);
  const current = ISO_VIEWS.find((v) => v.preset === iso)!;
  const go = (p: Preset) => {
    lastIso = p;
    setIso(p);
    view3dStore.getState().preset(p);
  };
  return (
    <>
      <Button variant="outline" className="min-w-11" onClick={() => go(iso)}>
        {current.label}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" className="w-6" aria-label="Isometric views" />}>
          <HugeiconsIcon icon={ArrowDown01Icon} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuRadioGroup value={iso} onValueChange={(v) => go(v as Preset)}>
            {ISO_VIEWS.map((v) => (
              <DropdownMenuRadioItem key={v.preset} value={v.preset} closeOnClick>
                <span className="w-7 font-semibold">{v.label}</span>
                <span className="text-muted-foreground">{v.hint}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** ISO ▾ / Top / Front: an animated camera move (instant under reduced motion). */
export function PresetButtons({ vertical = false }: { vertical?: boolean }) {
  return (
    <ButtonGroup
      orientation={vertical ? "vertical" : "horizontal"}
      className={vertical ? "w-full" : undefined}
    >
      <IsoButton />
      {PRESETS.map(([preset, label]) => (
        <Button key={preset} variant="outline" onClick={() => view3dStore.getState().preset(preset)}>
          {t(label)}
        </Button>
      ))}
    </ButtonGroup>
  );
}

/** Frame: mouse only, there is no key for it (F is the Opening tool's swing flip). */
export function FrameButton() {
  return (
    <Button
      variant="outline"

      title={t("view3d.frameTitle")}
      onClick={() => view3dStore.getState().frame()}
    >
      {t("view3d.frame")}
    </Button>
  );
}

/**
 * The 3D panel header. With 2D off the presets and Frame are on the 3D rail instead. Later slices
 * add Show Levels up to … and the Roof switch here (shown with 2D on or off).
 */
export function Header3D() {
  const show2d = useView3d((s) => s.show2d);
  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b bg-background px-2 py-1"
      role="toolbar"
      aria-label={t("view3d.cameraToolbar")}
    >
      {/* PROTOTYPE #162: Frame became Isolate; Show Levels up to and Roof moved to the bottom drawer. */}
      {show2d && <PresetButtons />}
    </div>
  );
}

/** Show Levels up to …: independent of the 2D active Level and of Floor / Attic mode. */
export function LevelsUpTo() {
  const plan = useSession((s) => s.plan);
  const upTo = useView3d((s) => s.upTo);
  const sorted = plan === null ? [] : levelsByElevation(plan);
  // A removed Level reads as All (the scene does the same).
  const value = sorted.some((l) => l.id === upTo) ? upTo! : "";
  return (
    <label className="inline-flex items-center gap-1.5 text-muted-foreground">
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

function RoofSwitch() {
  const roof = useView3d((s) => s.roof);
  return (
    <Toggle
      variant="outline"

      pressed={roof}
      title={t("view3d.roofTitle")}
      onPressedChange={(pressed) => view3dStore.getState().setRoof(pressed)}
    >
      {t("view3d.roof")}
    </Toggle>
  );
}

/** The rail while 2D is off: editing is in 2D, so it offers the way back and the camera. */
export function Rail3D() {
  return (
    <nav className="flex flex-col gap-2 border-r p-2 text-xs [grid-area:rail]" aria-label={t("view3d.rail")}>
      <p className="m-0 text-center leading-snug text-muted-foreground">{t("view3d.viewOnly")}</p>
      <Button variant="outline" onClick={() => view3dStore.getState().show("2d")}>
        {t("view3d.show2d")}
      </Button>
      <Separator className="mx-auto w-3/5" />
      <span className="text-center text-[0.625rem] text-muted-foreground">{t("view3d.camera")}</span>
      <PresetButtons vertical />
    </nav>
  );
}
