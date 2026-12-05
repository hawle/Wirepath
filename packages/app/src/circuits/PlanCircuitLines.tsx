import type { Plan } from "@wirepath/engine";
import { useRouting } from "../routing/routingStore.ts";
import { useSession } from "../session/store.ts";
import { CircuitLines } from "./CircuitLines.tsx";

/**
 * The straight box-to-box Circuit lines on the plan (as the prototype's wiring overlay): the
 * Circuit of each selected device, from the board through its boxes. Hidden while Routes is on,
 * where the real routes replace them (PRD #172 story 38).
 */
export function PlanCircuitLines({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const routesOn = useRouting((s) => s.routesOn);
  const selection = useSession((s) => s.selection);
  if (routesOn) return null;
  const devices = new Set(selection.filter((i) => i.kind === "device").map((i) => i.id));
  const circuits = plan.circuits.filter((c) => c.deviceIds.some((id) => devices.has(id)));
  return (
    <g data-circuit-lines="">
      {circuits.map((c) => (
        <CircuitLines key={c.id} plan={plan} circuitId={c.id} levelId={levelId} unit={1 / scale} />
      ))}
    </g>
  );
}
