import {
  boxPositions,
  distanceAlongFace,
  groupMembers,
  type DeviceGroupAlignment,
  type Plan,
  type WallDevice,
} from "@wirepath/engine";
import type { SelectionItem } from "../session/selection.ts";
import type { Point } from "../view/matrix.ts";
import { devicePose, devicesOnLevel } from "./geometry.ts";
import { selectsExactly } from "./groupSelection.ts";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

/*
 * How a Device group is drawn on the plan, in the pixels of a device symbol (drawn at a fixed size
 * whatever the zoom): x runs along the face, y out from it (negative into the room), like a lone
 * symbol, all turned by the group's `angleDeg`. One outline holds it; when every member is the
 * same kind one symbol stands for all of them with a count badge, else one icon per member: side
 * by side along the face for Horizontal, one beyond the other out from the face for Vertical (the
 * lowest member at the wall). The selected group is drawn expanded: one icon per member whatever
 * their kinds, so each member can be clicked. The plan positions of the members are kept for
 * routes and 3D; the plan draws the group where its middle is.
 */

/** The widest wall symbol (a switch's levers) and a wall symbol's depth out from its face, in symbol pixels. */
const SYMBOL_WIDTH_PX = 18;
const SYMBOL_DEPTH_PX = 14;
/** From one icon to the next along the face (Horizontal): a symbol and a small gap. */
const ALONG_PX = 20;
/** From one icon to the next out from the face (Vertical). */
const OUT_PX = 16;
/** Room between the icons and the outline. */
const PAD_PX = 3;
/** How far the outline reaches behind the face line, so it closes onto the wall. */
const BEHIND_PX = 1;

/** A drawing's turn in radians. */
const turnOf = (drawing: { angleDeg: number }) => (drawing.angleDeg * Math.PI) / 180;

export interface GroupIcon {
  /** The members it stands for: one, or all of them under one symbol. */
  readonly deviceIds: readonly string[];
  readonly type: DeviceType;
  readonly gangs: number;
  /** Where its symbol's origin is, in symbol pixels. */
  readonly x: number;
  readonly y: number;
}

export interface GroupDrawing {
  /** The middle of the members on their face, in plan mm, and the turn that faces the drawing into the room. */
  readonly at: Point;
  readonly angleDeg: number;
  readonly icons: readonly GroupIcon[];
  /** The boxes it holds (a socket or switch one per gang, any other device one), on a badge when one symbol stands for all; else null. */
  readonly count: number | null;
  /** The outline, in symbol pixels. */
  readonly outline: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** The heights its label shows when selected: Horizontal its one height, Vertical each member's from the floor up. */
  readonly heightsMm: readonly number[];
}

/**
 * The drawing of a group's members (in slot order, all on one face), or null when their face is
 * gone; `expanded` draws an icon per member even when they are all the same kind. The ghost of a
 * device about to join passes the members with itself among them.
 */
export function groupDrawing(
  plan: Plan,
  members: readonly WallDevice[],
  alignment: DeviceGroupAlignment,
  expanded = false,
): GroupDrawing | null {
  const first = members[0];
  if (first === undefined) return null;
  const offsets = members.map((m) => m.offsetMm);
  const middle = (Math.min(...offsets) + Math.max(...offsets)) / 2;
  const pose = devicePose(plan, { ...first, offsetMm: middle });
  const face = plan.wallFaces.find((f) => f.id === first.wallFaceId);
  if (pose === null || face === undefined) return null;
  const types = members.map((m) => plan.catalog.deviceTypes.find((t) => t.id === m.type));
  if (types.some((t) => t === undefined)) return null;
  const oneSymbol = !expanded && types.every((t) => t!.kind === types[0]!.kind);
  const n = members.length;

  // Which way along the face (from a to b) the symbol's x runs once turned.
  const radians = turnOf(pose);
  const along = (face.b.x - face.a.x) * Math.cos(radians) + (face.b.y - face.a.y) * Math.sin(radians);
  const sign = along < 0 ? -1 : 1;

  const outward = alignment === "vertical" && !oneSymbol;
  const icons: GroupIcon[] = oneSymbol
    ? [{ deviceIds: members.map((m) => m.id), type: types[0]!, gangs: 1, x: 0, y: 0 }]
    : members.map((m, i) => ({
        deviceIds: [m.id],
        type: types[i]!,
        gangs: m.gangs ?? types[i]!.gangs,
        x: outward ? 0 : sign * (i - (n - 1) / 2) * ALONG_PX,
        y: outward ? -i * OUT_PX : 0,
      }));
  const across = oneSymbol || outward ? 1 : n;
  const deep = outward ? n : 1;
  const width = (across - 1) * ALONG_PX + SYMBOL_WIDTH_PX + 2 * PAD_PX;
  const reach = SYMBOL_DEPTH_PX + (deep - 1) * OUT_PX + PAD_PX;
  const outline = { x: -width / 2, y: -reach, width, height: reach + BEHIND_PX };

  const heights = members.map((m) => m.heightMm);
  return {
    at: pose.at,
    angleDeg: pose.angleDeg,
    icons,
    count: oneSymbol ? members.reduce((sum, m) => sum + boxPositions(plan, m), 0) : null,
    outline,
    heightsMm: alignment === "horizontal" ? [...new Set(heights)] : [...heights].sort((a, b) => a - b),
  };
}

/**
 * A group's drawing as the plan shows it while `selection` is selected: expanded when the
 * selection is exactly the group (the Inspector then shows its Device group section).
 */
export const shownGroupDrawing = (
  plan: Plan,
  group: { readonly alignment: DeviceGroupAlignment; readonly deviceIds: readonly string[] },
  members: readonly WallDevice[],
  selection: readonly SelectionItem[],
): GroupDrawing | null =>
  groupDrawing(plan, members, group.alignment, selectsExactly(selection, group.deviceIds));

/**
 * Where a label `widthPx` x `heightPx` goes beyond a drawing's outline, out from the face: clear of
 * the outline whichever way the face runs (a label stays upright while the drawing turns).
 */
export function labelBeyond(drawing: GroupDrawing, widthPx: number, heightPx: number, scale: number): Point {
  const edge = drawingPoint(drawing, 0, drawing.outline.y, scale);
  const radians = turnOf(drawing);
  // Symbol -y (out from the face), turned.
  const out = { x: Math.sin(radians), y: -Math.cos(radians) };
  const reach = (Math.abs(out.x) * widthPx) / 2 + (Math.abs(out.y) * heightPx) / 2 + 4;
  return { x: edge.x + (out.x * reach) / scale, y: edge.y + (out.y * reach) / scale };
}

/** A point given in a drawing's symbol pixels, in plan mm at `scale` pixels per mm. */
export function drawingPoint(
  drawing: Pick<GroupDrawing, "at" | "angleDeg">,
  x: number,
  y: number,
  scale: number,
): Point {
  const radians = turnOf(drawing);
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: drawing.at.x + (x * cos - y * sin) / scale, y: drawing.at.y + (x * sin + y * cos) / scale };
}

/** Whether a plan point lies inside a drawing's outline (with `slackPx` around it), at `scale`. */
export function insideDrawing(drawing: GroupDrawing, point: Point, scale: number, slackPx = 0): boolean {
  const radians = turnOf(drawing);
  const dx = (point.x - drawing.at.x) * scale;
  const dy = (point.y - drawing.at.y) * scale;
  const x = dx * Math.cos(radians) + dy * Math.sin(radians);
  const y = -dx * Math.sin(radians) + dy * Math.cos(radians);
  const { outline } = drawing;
  return (
    x >= outline.x - slackPx &&
    x <= outline.x + outline.width + slackPx &&
    y >= outline.y - slackPx &&
    y <= outline.y + outline.height + slackPx
  );
}

/**
 * The member of a group (`members` in slot order, drawn as `drawing`) that a press at `point` takes:
 * with an icon per member, the one whose icon is nearest; with one symbol for them all, the member
 * nearest along the face (the later in slot order on a tie: the highest member of a Vertical group).
 */
export function memberAt(
  plan: Plan,
  drawing: GroupDrawing,
  members: readonly WallDevice[],
  point: Point,
  scale: number,
): WallDevice {
  const distance = (m: WallDevice): number => {
    const icon = drawing.icons.find((i) => i.deviceIds.length === 1 && i.deviceIds[0] === m.id);
    if (icon !== undefined) {
      const middle = drawingPoint(drawing, icon.x, icon.y - SYMBOL_DEPTH_PX / 2, scale);
      return Math.hypot(point.x - middle.x, point.y - middle.y);
    }
    const face = plan.wallFaces.find((f) => f.id === m.wallFaceId);
    return face === undefined ? Infinity : Math.abs(distanceAlongFace(face, point) - m.offsetMm);
  };
  const scored = members.map((m) => ({ m, d: distance(m) }));
  return scored.reduce((best, next) => (next.d <= best.d ? next : best)).m;
}

/** The Device groups with a member on a Level, each with its members in slot order. */
export function groupsOnLevel(plan: Plan, levelId: string) {
  if (plan.deviceGroups.length === 0) return [];
  const here = new Set(devicesOnLevel(plan, levelId).map((d) => d.id));
  return plan.deviceGroups.flatMap((group) => {
    const members = groupMembers(plan, group);
    return members.some((m) => here.has(m.id)) ? [{ group, members }] : [];
  });
}
