import type { Joint, WagoSize } from "../derived.ts";
import { boxesAndJoints, type BoxKind } from "../joints.ts";
import type { Plan } from "../schema.ts";
import { cableOrder } from "./routed.ts";

/*
 * The BOM's Joints section (PRD #256 story 20): the Wago Joints three ways, Totals | Per box |
 * Per Circuit. Joints come from the wiring (`boxesAndJoints`), not the routes: every cable is
 * counted, routed or not, so a missing route never shrinks a Wago.
 */

/** One Circuit's Wago Joints in one box: "L2: N 4 → Wago 5 · PE 4 → Wago 5 · L 4 → Wago 5". */
export interface JointLine {
  readonly circuitId: string;
  readonly joints: readonly Joint[];
}

/** A box in the Per box view: its kind and the device it sits behind, if derived. */
export interface JointBoxRef {
  /** The Joints' location: a box id (a ceiling light never has a Wago, so never shows). */
  readonly boxId: string;
  readonly kind: BoxKind;
  readonly deviceId?: string;
}

export interface JointBox extends JointBoxRef {
  /** One line per Circuit, in board order. */
  readonly lines: readonly JointLine[];
}

export interface JointCircuit {
  readonly circuitId: string;
  /** The boxes this Circuit has Wagos in, each with its Joints. */
  readonly boxes: readonly (JointBoxRef & { readonly joints: readonly Joint[] })[];
}

export interface JointsSection {
  /** Boxes with Wagos, from the board outwards (in the order the BOM's cables reach them). */
  readonly perBox: readonly JointBox[];
  /** Circuits with Wagos, in board order. */
  readonly perCircuit: readonly JointCircuit[];
  /** Wagos to buy by size: both Wagos of a linked pair, and no jumpers. */
  readonly wagos: Readonly<Record<WagoSize, number>>;
  /** All Wagos (the totals cell and the contents rail). */
  readonly totalWagos: number;
}

/** Items grouped by key, groups in the order their first item comes. */
function groupBy<T>(items: readonly T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group === undefined) groups.set(key(item), [item]);
    else group.push(item);
  }
  return [...groups.values()];
}

export function jointsSection(plan: Plan): JointsSection {
  const { boxes, joints } = boxesAndJoints(plan);
  const withWagos = joints.filter((j) => j.wagos.length > 0);

  // Box and Circuit ranks: where the BOM's cables (board order) first reach them.
  const location = new Map<string, string>();
  for (const b of boxes) location.set(b.deviceId ?? b.id, b.id);
  const boxRank = new Map<string, number>();
  const circuitRank = new Map<string, number>();
  for (const cable of [...plan.cables].sort(cableOrder(plan))) {
    if (!circuitRank.has(cable.circuitId)) circuitRank.set(cable.circuitId, circuitRank.size);
    for (const end of [cable.from, cable.to]) {
      const at = location.get(end) ?? end;
      if (!boxRank.has(at)) boxRank.set(at, boxRank.size);
    }
  }
  const refs = new Map(boxes.map((b) => [b.id, b]));
  const ref = (boxId: string): JointBoxRef => {
    const box = refs.get(boxId);
    return {
      boxId,
      kind: box?.kind ?? "room-junction",
      ...(box?.deviceId === undefined ? {} : { deviceId: box.deviceId }),
    };
  };
  const last = Number.MAX_SAFE_INTEGER;
  const rank = (ranks: Map<string, number>, id: string) => ranks.get(id) ?? last;
  // Stable: within a box and Circuit the Joints keep their role order.
  const byBox = [...withWagos].sort(
    (a, b) =>
      rank(boxRank, a.location) - rank(boxRank, b.location) ||
      rank(circuitRank, a.circuitId) - rank(circuitRank, b.circuitId),
  );
  const byCircuit = [...byBox].sort(
    (a, b) => rank(circuitRank, a.circuitId) - rank(circuitRank, b.circuitId),
  );

  const wagos: Record<WagoSize, number> = { 2: 0, 3: 0, 5: 0 };
  for (const joint of withWagos) for (const size of joint.wagos) wagos[size] += 1;
  return {
    perBox: groupBy(byBox, (j) => j.location).map((list) => ({
      ...ref(list[0]!.location),
      lines: groupBy(list, (j) => j.circuitId).map((js) => ({ circuitId: js[0]!.circuitId, joints: js })),
    })),
    perCircuit: groupBy(byCircuit, (j) => j.circuitId).map((list) => ({
      circuitId: list[0]!.circuitId,
      boxes: groupBy(list, (j) => j.location).map((js) => ({ ...ref(js[0]!.location), joints: js })),
    })),
    wagos,
    totalWagos: wagos[2] + wagos[3] + wagos[5],
  };
}
