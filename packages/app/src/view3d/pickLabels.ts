import type { Plan } from "@wirepath/engine";
import { t } from "../messages/t.ts";
import type { Pick } from "./scene/picking.ts";

const label = (kind: string, name: string) => t("view3d.pick.label", { kind, name });

/** "Switch · Kitchen", "Wall · 240 mm": what a right-click menu row says about a pick. */
export function pickLabel(plan: Plan, pick: Pick): string {
  switch (pick.kind) {
    case "device": {
      const device = plan.devices.find((d) => d.id === pick.id);
      const type = plan.catalog.deviceTypes.find((x) => x.id === device?.type);
      const space = plan.spaces.find((s) => s.id === device?.spaceId);
      return label(
        type === undefined ? t("view3d.pick.device.socket") : t(`view3d.pick.device.${type.kind}`),
        space?.name ?? type?.name ?? pick.id,
      );
    }
    case "opening": {
      const opening = plan.openings.find((o) => o.id === pick.id);
      const type = plan.catalog.openingTypes.find((x) => x.id === opening?.type);
      return label(t(`view3d.pick.opening.${opening?.kind ?? "door"}`), type?.name ?? pick.id);
    }
    case "wall": {
      const wall = plan.walls.find((w) => w.id === pick.id);
      return label(
        t("view3d.pick.wall"),
        wall === undefined ? pick.id : `${Math.round(wall.thicknessMm)} mm`,
      );
    }
    case "room": {
      const room = plan.spaces.find((s) => s.id === pick.id);
      return label(t("view3d.pick.room"), room?.name ?? pick.id);
    }
    case "divider": {
      const divider = plan.roomDividers.find((d) => d.id === pick.id);
      let length = 0;
      const line = divider?.polyline ?? [];
      for (let i = 0; i + 1 < line.length; i++)
        length += Math.hypot(line[i + 1]!.x - line[i]!.x, line[i + 1]!.y - line[i]!.y);
      return label(
        t("view3d.pick.divider"),
        divider === undefined ? pick.id : `${(length / 1000).toFixed(1)} m`,
      );
    }
    case "attic-area": {
      const area = plan.atticAreas.find((a) => a.id === pick.id);
      return label(t("view3d.pick.attic-area"), area === undefined ? pick.id : t(`area.${area.kind}`));
    }
  }
}
