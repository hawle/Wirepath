import type { Joint } from "../derived.ts";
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
  readonly wagos: Readonly<Record<2 | 3 | 5, number>>;
  /** All Wagos (the totals cell and the contents rail). */
  readonly totalWagos: number;
}

export function jointsSection(plan: Plan): JointsSection {
  const { boxes, joints } = boxesAndJoints(plan);
  const wago = joints.filter((j) => j.wagos.length > 0);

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
  const ref = new Map<string, JointBoxRef>(
    boxes.map((b) => [
      b.id,
      { boxId: b.id, kind: b.kind, ...(b.deviceId === undefined ? {} : { deviceId: b.deviceId }) },
    ]),
  );
  const last = Number.MAX_SAFE_INTEGER;
  const sorted = [...wago].sort(
    (a, b) =>
      (boxRank.get(a.location) ?? last) - (boxRank.get(b.location) ?? last) ||
      (circuitRank.get(a.circuitId) ?? last) - (circuitRank.get(b.circuitId) ?? last),
  );

  const perBox: JointBox[] = [];
  const perCircuit = new Map<string, Map<string, Joint[]>>();
  for (const joint of sorted) {
    let box = perBox.at(-1);
    if (box?.boxId !== joint.location) {
      box = { ...(ref.get(joint.location) ?? { boxId: joint.location, kind: "room-junction" }), lines: [] };
      perBox.push(box);
    }
    const lines = box.lines as JointLine[];
    const line = lines.at(-1);
    if (line?.circuitId === joint.circuitId) (line.joints as Joint[]).push(joint);
    else lines.push({ circuitId: joint.circuitId, joints: [joint] });
    const ofCircuit = perCircuit.get(joint.circuitId) ?? new Map<string, Joint[]>();
    ofCircuit.set(joint.location, [...(ofCircuit.get(joint.location) ?? []), joint]);
    perCircuit.set(joint.circuitId, ofCircuit);
  }

  const wagos = { 2: 0, 3: 0, 5: 0 };
  for (const joint of wago) for (const size of joint.wagos) wagos[size] += 1;
  return {
    perBox,
    perCircuit: [...perCircuit]
      .sort(([a], [b]) => (circuitRank.get(a) ?? last) - (circuitRank.get(b) ?? last))
      .map(([circuitId, byBox]) => ({
        circuitId,
        boxes: [...byBox].map(([boxId, list]) => ({
          ...(ref.get(boxId) ?? { boxId, kind: "room-junction" as const }),
          joints: list,
        })),
      })),
    wagos,
    totalWagos: wagos[2] + wagos[3] + wagos[5],
  };
}
