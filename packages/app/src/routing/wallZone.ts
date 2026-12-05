import type { WallZoneMode } from "@wirepath/engine";
import { t } from "../messages/t.ts";

export const WALL_ZONE_MODES: readonly WallZoneMode[] = ["vertical", "vertical+upper", "vertical+lower"];

const LABELS: Record<WallZoneMode, () => string> = {
  vertical: () => t("wallZone.vertical"),
  "vertical+upper": () => t("wallZone.vertical+upper"),
  "vertical+lower": () => t("wallZone.vertical+lower"),
};

/** A Wall-zone mode in plain words. */
export const wallZoneLabel = (mode: WallZoneMode) => LABELS[mode]();
