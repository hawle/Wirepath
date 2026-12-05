import { nextId } from "../ids.ts";
import { removeObjects } from "../references.ts";
import type { Plan } from "../schema.ts";
import { circuitSummary } from "../topology.ts";
import { circuitWiring } from "../wiring.ts";
import { EditError, type EditHandlers } from "./common.ts";

/*
 * The user's changes to the wiring (PRD #172 stories 20 and 22): the order of a Circuit's boxes and
 * chains, and the boxes the user places. Any change to an order pins it (`Circuit.pinnedOrder`):
 * the order as the Cables have it now, with the change made; `applyEdit` then re-proposes the Cables.
 * A placed box has a counter id (`box-<n>`) and takes the devices of its Space and cross-section.
 */

type Order = { boxIds: string[]; chains: { boxId: string; deviceIds: string[] }[] };
type Box = Plan["boxes"][number];

/** A dragged box snaps to this plan lattice (mm), like a Waypoint. */
const BOX_LATTICE_MM = 100;
/** How far apart the boxes placed together (one per cross-section) go. */
const SPACING_MM = 200;

/**
 * Whether the user placed the box (Place box, `box-<n>`), rather than the topology proposing it
 * (a derived `box:` id). Only a placed box can be removed.
 */
export const isPlacedBox = (box: Pick<Box, "id">): boolean => /^box-[1-9]\d*$/.test(box.id);

/** The order the Circuit's Cables have now, as a copy to change. */
function orderOf(plan: Plan, circuitId: string): Order {
  const wiring = circuitWiring(plan, circuitId);
  if (wiring === undefined) throw new EditError(`Circuit ${circuitId} does not exist`);
  return {
    boxIds: [...wiring.boxIds],
    chains: wiring.chains.map((c) => ({ ...c, deviceIds: [...c.deviceIds] })),
  };
}

function pin(plan: Plan, circuitId: string, order: Order): Plan {
  return {
    ...plan,
    circuits: plan.circuits.map((c) => (c.id === circuitId ? { ...c, pinnedOrder: order } : c)),
  };
}

/** The chain holding a device, and the chains of its box. */
function chainOf(order: Order, deviceId: string) {
  const found = order.chains.find((c) => c.deviceIds.includes(deviceId));
  if (found === undefined) throw new EditError(`device ${deviceId} is in no chain of the Circuit`);
  return { found, siblings: order.chains.filter((c) => c.boxId === found.boxId) };
}

export const wiringOrderEdits = {
  /** Put a Circuit's box at `index` in its Feeder / Hub link order. */
  moveBox(
    plan: Plan,
    { circuitId, boxId, index }: { circuitId: string; boxId: string; index: number },
  ): Plan {
    const order = orderOf(plan, circuitId);
    if (!order.boxIds.includes(boxId)) throw new EditError(`box ${boxId} is not on the Circuit`);
    const rest = order.boxIds.filter((id) => id !== boxId);
    rest.splice(Math.max(0, Math.min(index, rest.length)), 0, boxId);
    return pin(plan, circuitId, { ...order, boxIds: rest });
  },

  /**
   * Move a device within its box's chains: to position `index` of the box's chain number `chain`
   * (counted before the move, `index` after taking the device out); `chain` one past the last
   * starts a new chain. A chain left empty goes.
   */
  moveChainDevice(
    plan: Plan,
    {
      circuitId,
      deviceId,
      chain,
      index,
    }: { circuitId: string; deviceId: string; chain: number; index: number },
  ): Plan {
    const order = orderOf(plan, circuitId);
    const { found, siblings } = chainOf(order, deviceId);
    if (!Number.isInteger(chain) || chain < 0 || chain > siblings.length)
      throw new EditError(`the box has no chain ${chain}`);
    found.deviceIds = found.deviceIds.filter((id) => id !== deviceId);
    const groups = siblings.map((c) => c.deviceIds);
    if (chain === siblings.length) groups.push([deviceId]);
    else groups[chain]!.splice(Math.max(0, Math.min(index, groups[chain]!.length)), 0, deviceId);
    const rebuilt = groups
      .filter((g) => g.length > 0)
      .map((deviceIds) => ({ boxId: found.boxId, deviceIds }));
    const others = order.chains.filter((c) => c.boxId !== found.boxId);
    return pin(plan, circuitId, { ...order, chains: [...others, ...rebuilt] });
  },

  /** Split a chain in two at a device: it becomes the first of a new chain from the same box. */
  splitChain(plan: Plan, { circuitId, deviceId }: { circuitId: string; deviceId: string }): Plan {
    const order = orderOf(plan, circuitId);
    const { found } = chainOf(order, deviceId);
    const at = found.deviceIds.indexOf(deviceId);
    if (at === 0) throw new EditError("the first device of a chain cannot start a new chain");
    const i = order.chains.indexOf(found);
    const tail = found.deviceIds.splice(at);
    order.chains.splice(i + 1, 0, { boxId: found.boxId, deviceIds: tail });
    return pin(plan, circuitId, order);
  },

  /** Let a Circuit's order go back to the tool's proposal. */
  unpinOrder(plan: Plan, { circuitId }: { circuitId: string }): Plan {
    if (!plan.circuits.some((c) => c.id === circuitId))
      throw new EditError(`Circuit ${circuitId} does not exist`);
    return {
      ...plan,
      circuits: plan.circuits.map((c) => {
        if (c.id !== circuitId || c.pinnedOrder === undefined) return c;
        const { pinnedOrder: _gone, ...rest } = c;
        return rest;
      }),
    };
  },

  /**
   * Place a Room junction box in a room or outdoors. It takes the devices of that Space with its
   * cross-section instead of the proposed box. With cross-sections kept apart and none given, one
   * box is placed per cross-section the Space's Circuits use.
   */
  addBox(
    plan: Plan,
    {
      spaceId,
      position,
      crossSectionMm2,
    }: { spaceId: string; position: Box["position"]; crossSectionMm2?: number },
  ): Plan {
    const space = plan.spaces.find((s) => s.id === spaceId);
    if (space === undefined) throw new EditError(`space ${spaceId} does not exist`);
    if (space.kind === "attic") throw new EditError("a box is placed in a room or outdoors");
    const sections = new Set<number>();
    if (crossSectionMm2 !== undefined) sections.add(crossSectionMm2);
    else if (plan.preferences.noMixingCrossSections)
      for (const c of plan.circuits) {
        const summary = circuitSummary(plan, c.id);
        const here = c.deviceIds.some((id) => plan.devices.find((d) => d.id === id)?.spaceId === spaceId);
        if (here && summary !== undefined && summary.feeds !== "direct")
          sections.add(summary.crossSectionMm2);
      }
    const counters = { ...plan.counters };
    const list: (number | undefined)[] =
      sections.size === 0 ? [undefined] : [...sections].sort((a, b) => a - b);
    const added = list.map((cs, i): Box => ({
      id: nextId(counters, "box"),
      type: "room-junction",
      position: { ...position, x: position.x + i * SPACING_MM },
      spaceId,
      ...(cs === undefined ? {} : { crossSectionMm2: cs }),
      pinned: true,
    }));
    return { ...plan, counters, boxes: [...plan.boxes, ...added] };
  },

  /**
   * Drag a box to a plan point (PRD #172 story 46), at its height. A proposed box stays pinned
   * there and is marked as moved by the user (pin dot, Unpin); a box you placed just moves.
   */
  moveBoxTo(plan: Plan, { boxId, position }: { boxId: string; position: { x: number; y: number } }): Plan {
    const box = plan.boxes.find((b) => b.id === boxId);
    if (box === undefined) throw new EditError(`box ${boxId} does not exist`);
    const at = {
      x: Math.round(position.x / BOX_LATTICE_MM) * BOX_LATTICE_MM,
      y: Math.round(position.y / BOX_LATTICE_MM) * BOX_LATTICE_MM,
    };
    const next: Box = {
      ...box,
      position: { ...box.position, x: at.x + 0, y: at.y + 0 },
      ...(isPlacedBox(box) ? {} : { pinned: true, moved: true as const }),
    };
    return { ...plan, boxes: plan.boxes.map((b) => (b.id === boxId ? next : b)) };
  },

  /** Unpin a proposed box: it follows the proposal again (and loses its pin dot). */
  unpinBox(plan: Plan, { boxId }: { boxId: string }): Plan {
    const box = plan.boxes.find((b) => b.id === boxId);
    if (box === undefined) throw new EditError(`box ${boxId} does not exist`);
    if (isPlacedBox(box)) throw new EditError("a box you placed stays where you put it");
    const { moved: _moved, ...rest } = box;
    return { ...plan, boxes: plan.boxes.map((b) => (b.id === boxId ? { ...rest, pinned: false } : b)) };
  },

  /** Remove a box the user placed; its devices go back to the proposed box. */
  removeBox(plan: Plan, { boxId }: { boxId: string }): Plan {
    const box = plan.boxes.find((b) => b.id === boxId);
    if (box === undefined) throw new EditError(`box ${boxId} does not exist`);
    if (!isPlacedBox(box)) throw new EditError("only a box you placed can be removed");
    return removeObjects(plan, "boxes", [boxId]);
  },
} satisfies EditHandlers;
