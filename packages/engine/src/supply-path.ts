import type { Plan } from "./schema.ts";
import { switchLinks } from "./switch-links.ts";

/**
 * A device's Supply path: the Cables that make it work, in order from the board. That is the
 * Feeder, the Hub links through each Room junction box, the chain (or the Direct connection) to the
 * device, and for a light the Cables to each switch that controls it (with the Hub links to that
 * switch's box when it hangs off another box). Cable ids, none twice; empty for a device with no
 * Cable, and for the board.
 */
export function supplyPath(plan: Plan, deviceId: string): string[] {
  const circuitId = plan.cables.find((c) => c.to === deviceId)?.circuitId;
  if (circuitId === undefined) return [];
  const cables = plan.cables.filter((c) => c.circuitId === circuitId);
  // Where the Circuit starts: the ends nothing on it leads into (the board, or a first box).
  const into = new Set(cables.map((c) => c.to));
  const roots = [...new Set(cables.map((c) => c.from))].filter((id) => !into.has(id));

  const pathTo = (target: string): string[] => {
    const via = new Map<string, { from: string; cableId: string }>();
    const seen = new Set(roots);
    const queue = [...roots];
    for (let n = queue.shift(); n !== undefined && n !== target; n = queue.shift()) {
      for (const c of cables) {
        if (c.from !== n || seen.has(c.to)) continue;
        seen.add(c.to);
        via.set(c.to, { from: n, cableId: c.id });
        queue.push(c.to);
      }
    }
    const ids: string[] = [];
    for (let at = via.get(target); at !== undefined; at = via.get(at.from)) ids.unshift(at.cableId);
    return ids;
  };

  const ids = pathTo(deviceId);
  // A switch controls a light through a gang: `deviceId:gang` is the link's key.
  const switches = [...switchLinks(plan)]
    .filter(([, link]) => link.lightIds.includes(deviceId))
    .map(([key]) => key.split(":")[0]!);
  for (const switchId of new Set(switches))
    for (const id of pathTo(switchId)) if (!ids.includes(id)) ids.push(id);
  return ids;
}
