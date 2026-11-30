import type { Plan } from "@wirepath/engine";
import { createStore } from "zustand";
import type { Ghost } from "./placement.ts";

export type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** The catalog type armed in the Device tool. */
export interface DeviceOptions {
  readonly typeId: string;
  setType(typeId: string): void;
}

/** Stays across Level and tool changes: the chosen type stays armed until Esc leaves the tool. */
export const deviceOptions = createStore<DeviceOptions>()((set) => ({
  typeId: "socket",
  setType: (typeId) => set({ typeId }),
}));

/** The armed type of a Plan's catalog: the chosen one, else the first type. */
export function armedDeviceType(plan: Plan, typeId: string): DeviceType | undefined {
  return plan.catalog.deviceTypes.find((d) => d.id === typeId) ?? plan.catalog.deviceTypes[0];
}

/** What the Device tool is showing: the device that would be placed under the pointer. */
export interface DeviceDraft {
  readonly ghost: Ghost | null;
}

export const EMPTY_DEVICE_DRAFT: DeviceDraft = { ghost: null };

export const deviceDraft = createStore<DeviceDraft>()(() => EMPTY_DEVICE_DRAFT);
