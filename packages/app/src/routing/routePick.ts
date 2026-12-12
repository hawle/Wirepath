import { isPlacedBox, supplyPath, type CableKind, type Plan, type RoutingResult } from "@wirepath/engine";
import { circuitColors } from "../circuits/colors.ts";
import { t, type MessageKey } from "../messages/t.ts";
import { formatCableMetres } from "../units/length.ts";
import { planeOf } from "./pins.ts";

type P3 = { readonly x: number; readonly y: number; readonly z: number };
type RouteLeg = Plan["routeLegs"][number];

/**
 * What the Select tool picked on the Routes layer (#186), in 2D or 3D:
 *
 * - a **run**: one straight stretch between two points where cables join or part, with the cables
 *   on it (kept with the pick, as the views found them); `legId` is the Route leg of one of them,
 *   which gives the run's kind;
 * - a **Drill point** or a **Crossing** of the last routing result, by id;
 * - a **Room junction box**, by id (its cables are the ones that start or end there);
 * - a **Waypoint** ◆ (#190): every Waypoint at one spot (`ids`, one per cable locked there; `id`
 *   is the first).
 */
export type RoutePick =
  | {
      readonly kind: "run";
      readonly legId: string;
      readonly a: P3;
      readonly b: P3;
      readonly cableIds: readonly string[];
    }
  | { readonly kind: "drill"; readonly id: string }
  | { readonly kind: "crossing"; readonly id: string }
  | { readonly kind: "box"; readonly id: string }
  | { readonly kind: "waypoint"; readonly id: string; readonly ids: readonly string[] };

type Marks = Pick<RoutingResult, "drillPoints" | "crossings">;

/** What is not picked fades to this, in 2D and 3D (a legend hover dims to 0.2). */
export const PICK_FADE = 0.15;
/** How far the other routes fade when a device selection lights its own cables: softer than a pick. */
export const SELECTION_FADE = 0.3;

/** The cables that start or end at a box: the ones that meet there. */
export const cablesAtBox = (plan: Plan, boxId: string): string[] =>
  plan.cables.filter((c) => c.from === boxId || c.to === boxId).map((c) => c.id);

/**
 * The cables of a pick that the Plan still has, or null when what was picked is gone (a Drill
 * point or Crossing no longer in the result, a deleted box).
 */
export function pickedCableIds(plan: Plan, result: Marks | null, pick: RoutePick): string[] | null {
  const exists = new Set(plan.cables.map((c) => c.id));
  const present = (ids: readonly string[]) => ids.filter((id) => exists.has(id));
  switch (pick.kind) {
    case "run":
      return present(pick.cableIds);
    case "drill": {
      const drill = result?.drillPoints.find((d) => d.id === pick.id);
      return drill === undefined ? null : present(drill.cableIds);
    }
    case "crossing": {
      const crossing = result?.crossings.find((c) => c.id === pick.id);
      return crossing === undefined ? null : present(crossing.cableIds);
    }
    case "box":
      if (!plan.boxes.some((b) => b.id === pick.id)) return null;
      return cablesAtBox(plan, pick.id);
    case "waypoint": {
      const waypoints = plan.waypoints.filter((w) => pick.ids.includes(w.id));
      return waypoints.length === 0 ? null : present(waypoints.map((w) => w.cableId));
    }
  }
}

/** What lights the Routes layer: the pick, the cable isolated from it, the row under the pointer. */
export interface PickLight {
  readonly picked: RoutePick | null;
  readonly isolatedCable: string | null;
  readonly hoverCable: string | null;
  /** The cables of the Supply path Isolate shows (#187): lit when nothing is picked. */
  readonly supply?: readonly string[] | null;
  /** The cables of the selected devices (`cablesOfDevices`): lit when nothing else lights cables. */
  readonly selected?: readonly string[] | null;
}

/**
 * The whole route of the selected devices: each one's Supply path (from the board, through the
 * Room junction boxes, to the device; for a light also the cables to its switches) plus every
 * cable that ends at it. Null when there are none.
 */
export function cablesOfDevices(plan: Plan, deviceIds: ReadonlySet<string>): readonly string[] | null {
  if (deviceIds.size === 0) return null;
  const ids = new Set<string>();
  for (const id of deviceIds) for (const cableId of supplyPath(plan, id)) ids.add(cableId);
  for (const c of plan.cables) if (deviceIds.has(c.from) || deviceIds.has(c.to)) ids.add(c.id);
  return ids.size === 0 ? null : [...ids];
}

/** How far an unlit cable fades: hard under a pick or the Supply path, softly under a device selection. */
export const fadeOf = (light: PickLight): number =>
  light.picked === null && (light.supply ?? null) === null ? SELECTION_FADE : PICK_FADE;

/**
 * The cables that stay lit (the others fade), or null when nothing is picked or isolated: the
 * hovered row's cable, else the isolated one, else every cable of the pick, else the Supply path.
 */
export function litCables(plan: Plan, result: Marks | null, light: PickLight): ReadonlySet<string> | null {
  const supply = light.supply ?? null;
  if (light.picked === null && supply === null) {
    const selected = light.selected ?? null;
    return selected === null ? null : new Set(selected);
  }
  if (light.hoverCable !== null) return new Set([light.hoverCable]);
  if (light.isolatedCable !== null) return new Set([light.isolatedCable]);
  if (light.picked === null) return new Set(supply);
  return new Set(pickedCableIds(plan, result, light.picked) ?? []);
}

const RUN_TITLE: Record<RouteLeg["kind"], MessageKey> = {
  attic: "routePick.atticRun",
  "wall-zone": "routePick.wallZoneRun",
  drop: "routePick.drop",
  "device-stub": "routePick.deviceStub",
};

/** The Inspector's heading for a pick: "Attic run" and "1.9 m", and the cables there. */
export interface PickHeading {
  readonly title: string;
  readonly detail: string;
  readonly cableIds: readonly string[];
}

export function pickHeading(plan: Plan, result: Marks | null, pick: RoutePick): PickHeading | null {
  const cableIds = pickedCableIds(plan, result, pick);
  if (cableIds === null) return null;
  // pickedCableIds found the Drill point, Crossing or box, so the lookups below cannot miss.
  switch (pick.kind) {
    case "run": {
      const kind = plan.routeLegs.find((s) => s.id === pick.legId)?.kind ?? "attic";
      const length = Math.hypot(pick.b.x - pick.a.x, pick.b.y - pick.a.y, pick.b.z - pick.a.z);
      return { title: t(RUN_TITLE[kind]), detail: formatCableMetres(length), cableIds };
    }
    case "drill": {
      const drill = result!.drillPoints.find((d) => d.id === pick.id)!;
      return {
        title: t("routePick.drill"),
        detail: t(drill.kind === "ceiling" ? "routePick.throughCeiling" : "routePick.throughWall"),
        cableIds,
      };
    }
    case "crossing": {
      const crossing = result!.crossings.find((c) => c.id === pick.id)!;
      return {
        title: t("routePick.crossing"),
        detail: t("routePick.throughAvoid", { length: formatCableMetres(crossing.lengthMm) }),
        cableIds,
      };
    }
    case "box": {
      const box = plan.boxes.find((b) => b.id === pick.id)!;
      const room = plan.spaces.find((s) => s.id === box.spaceId)?.name ?? "";
      return {
        title: t("routePick.box"),
        detail: isPlacedBox(box) ? t("routePick.boxPlaced", { room }) : room,
        cableIds,
      };
    }
    case "waypoint": {
      const first = plan.waypoints.find((w) => pick.ids.includes(w.id))!;
      const at = first.position;
      // A moved Drop (#191): its ceiling Waypoints are the Drill point the user moved.
      if (first.end !== undefined)
        return { title: t("routePick.drill"), detail: t("routePick.movedByYou"), cableIds };
      return {
        title: t("routePick.waypoint"),
        detail: t(`routePick.plane.${planeOf(plan, at.z)}`),
        cableIds,
      };
    }
  }
}

/** "1 cable here", "3 cables here". */
export const cablesHere = (count: number): string =>
  count === 1 ? t("routePick.cableHere") : t("routePick.cablesHere", { count });

const KIND_LABEL: Record<CableKind, MessageKey> = {
  feeder: "routePick.kind.feeder",
  "hub-link": "routePick.kind.hubLink",
  "chain-hop": "routePick.kind.chain",
  "switch-cable": "routePick.kind.switchCable",
  direct: "routePick.kind.direct",
};

/** One cable's row in the Inspector: its Circuit, kind, ends and routed length. */
export interface CableRow {
  readonly cableId: string;
  readonly circuitCode: string;
  readonly color: string;
  readonly kind: string;
  readonly from: string;
  readonly to: string;
  readonly length: string;
}

/**
 * A cable end's name: "Main board", "Socket · Kitchen", "Kitchen box". Two Room junction boxes in
 * one room add their Cross-section: "Living box (1.5 mm²)".
 */
export function endName(plan: Plan, id: string): string {
  const box = plan.boxes.find((b) => b.id === id);
  if (box !== undefined) {
    const name = t("wiring.box", { room: plan.spaces.find((s) => s.id === box.spaceId)?.name ?? "" });
    const shared = plan.boxes.some((b) => b !== box && b.spaceId === box.spaceId);
    return shared && box.crossSectionMm2 !== undefined
      ? t("wiring.boxCrossSection", { box: name, mm2: box.crossSectionMm2 })
      : name;
  }
  const device = plan.devices.find((d) => d.id === id);
  const type = plan.catalog.deviceTypes.find((x) => x.id === device?.type);
  if (type?.kind === "board") return t("wiring.board");
  const room = plan.spaces.find((s) => s.id === device?.spaceId)?.name ?? "";
  const kind = type === undefined ? id : t(`view3d.pick.device.${type.kind}`);
  return t("view3d.pick.label", { kind, name: room });
}

/** The rows for the cables; lengths are the routing result's (empty before the first result). */
export function cableRows(
  plan: Plan,
  result: Pick<RoutingResult, "summary"> | null,
  cableIds: readonly string[],
): CableRow[] {
  const colors = circuitColors(plan);
  const length = result?.summary.lengthByCableMm ?? {};
  return cableIds.flatMap((id) => {
    const cable = plan.cables.find((c) => c.id === id);
    if (cable === undefined) return [];
    return [
      {
        cableId: id,
        circuitCode: plan.circuits.find((c) => c.id === cable.circuitId)?.label ?? "",
        color: colors.get(cable.circuitId) ?? "currentColor",
        kind: t(KIND_LABEL[cable.kind]),
        from: endName(plan, cable.from),
        to: endName(plan, cable.to),
        length: length[id] === undefined ? "" : formatCableMetres(length[id]),
      },
    ];
  });
}
