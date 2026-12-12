import { switchGangs, type Plan } from "@wirepath/engine";
import type { SelectionItem } from "../session/selection.ts";

const NONE: ReadonlyMap<string, readonly number[]> = new Map();

/**
 * The lights the selected switches turn on (one switch, or the switches of a selected Device
 * group), by light id, each with the gangs that turn it on, numbered only for a switch of two or
 * more gangs (empty for a one-gang switch). The 2D plan draws them "linked" with those numbers;
 * 3D gives them the linked look.
 */
export function linkedLights(
  plan: Plan,
  selection: readonly SelectionItem[],
): ReadonlyMap<string, readonly number[]> {
  const selected = new Set(selection.filter((i) => i.kind === "device").map((i) => i.id));
  if (selected.size === 0) return NONE;
  const out = new Map<string, number[]>();
  for (const output of plan.switchedOutputs)
    for (const { deviceId, gang } of output.switches) {
      if (!selected.has(deviceId)) continue;
      const device = plan.devices.find((d) => d.id === deviceId);
      if (device === undefined) continue;
      const numbered = switchGangs(plan, device) > 1;
      for (const id of output.lightIds) {
        const gangs = out.get(id) ?? [];
        if (numbered && !gangs.includes(gang)) gangs.push(gang);
        out.set(id, gangs);
      }
    }
  for (const gangs of out.values()) gangs.sort((a, b) => a - b);
  return out;
}
