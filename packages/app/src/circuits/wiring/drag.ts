import type { DragEvent } from "react";
import { sessionStore } from "../../session/store.ts";
import type { TreeBox, TreeCircuit } from "./tree.ts";

/*
 * Drag to reorder in the tree, on top of the engine's order edits (the buttons in the inspector
 * stay as the keyboard path). A box row drags onto another box of the same Circuit; a device drags
 * onto another device of the same box and goes before it. What is dragged is kept here, because
 * a drag's data is unreadable until the drop.
 */

type Dragged =
  | { kind: "box"; circuitId: string; boxId: string }
  | { kind: "device"; circuitId: string; boxId: string; deviceId: string };

let dragged: Dragged | null = null;

export function startDrag(event: DragEvent, item: Dragged): void {
  dragged = item;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", "");
  event.stopPropagation();
}

export const endDrag = (): void => {
  dragged = null;
};

/** Whether the drag in progress may drop on this box row. */
export const boxDropAllowed = (circuitId: string, boxId: string): boolean =>
  dragged?.kind === "box" && dragged.circuitId === circuitId && dragged.boxId !== boxId;

/** Whether the drag in progress may drop on this device. */
export const deviceDropAllowed = (circuitId: string, boxId: string, deviceId: string): boolean =>
  dragged?.kind === "device" &&
  dragged.circuitId === circuitId &&
  dragged.boxId === boxId &&
  dragged.deviceId !== deviceId;

const edit = (e: Parameters<ReturnType<typeof sessionStore.getState>["applyEdit"]>[0]) =>
  sessionStore.getState().applyEdit(e);

/** Drop the dragged box where `onBoxId` is in the Circuit's order. */
export function dropOnBox(circuit: TreeCircuit, onBoxId: string): void {
  const item = dragged;
  endDrag();
  if (item?.kind !== "box" || item.circuitId !== circuit.circuit.id) return;
  const to = circuit.boxes.findIndex((b) => b.boxId === onBoxId);
  if (to >= 0) edit({ type: "moveBox", circuitId: item.circuitId, boxId: item.boxId, index: to });
}

/** Drop the dragged device just before `beforeId`, in that device's chain. */
export function dropOnDevice(circuitId: string, box: TreeBox, beforeId: string): void {
  const item = dragged;
  endDrag();
  if (item?.kind !== "device" || item.circuitId !== circuitId || item.boxId !== box.boxId) return;
  const chain = box.chains.findIndex((c) => c.devices.some((d) => d.device.id === beforeId));
  if (chain < 0) return;
  // The position among the chain's devices once the dragged one is out of it.
  const rest = box.chains[chain]!.devices.filter((d) => d.device.id !== item.deviceId);
  const index = rest.findIndex((d) => d.device.id === beforeId);
  edit({ type: "moveChainDevice", circuitId, deviceId: item.deviceId, chain, index });
}
