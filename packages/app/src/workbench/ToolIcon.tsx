import {
  BrickWallIcon,
  CancelSquareIcon,
  Cursor01Icon,
  DashedLine01Icon,
  Door01Icon,
  FloorPlanIcon,
  HandIcon,
  Home03Icon,
  Package01Icon,
  PlugSocketIcon,
  Route01Icon,
  RulerIcon,
  SquareDashedIcon,
  SquareIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ToolId } from "../keymap/registry.ts";

/** One icon set (hugeicons), one stroke, one size for every tool. */
const ICONS: Record<ToolId, IconSvgElement> = {
  select: Cursor01Icon,
  pan: HandIcon,
  calibrate: RulerIcon,
  wallFace: BrickWallIcon,
  rectangle: SquareIcon,
  divider: DashedLine01Icon,
  room: FloorPlanIcon,
  opening: Door01Icon,
  device: PlugSocketIcon,
  box: Package01Icon,
  eave: Home03Icon,
  trunk: Route01Icon,
  avoid: SquareDashedIcon,
  keepOut: CancelSquareIcon,
};

/** A tool's icon, drawn in the current text colour. */
export function ToolIcon({ tool }: { tool: ToolId }) {
  return <HugeiconsIcon icon={ICONS[tool]} strokeWidth={2} className="size-4" aria-hidden="true" />;
}
