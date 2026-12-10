import type { BoxKind, Joint, JointBoxRef, Plan, WagoSize } from "@wirepath/engine";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { circuitColors } from "../circuits/colors.ts";
import { t, type MessageKey } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { CircuitChip } from "./CircuitChip.tsx";
import { type JointsView, useJointsView, jointsViewStore } from "./jointsView.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td } from "./table.ts";

/**
 * The Joints section (PRD #256 story 20, prototype `joints.png`): a Totals | Per box | Per Circuit
 * switch, Totals first. Totals is the Wagos to buy by size (both Wagos of a linked pair, no
 * jumpers); Per box has one line per Circuit in each box, "L2: N 4 → Wago 5 · PE 4 → Wago 5 · …",
 * with the jumper past 5; Per Circuit the same lines per box under each Circuit.
 */
export function JointsSection({ bom, plan }: BomSectionProps) {
  const view = useJointsView((s) => s.view);
  const joints = bom.joints;
  return (
    <div className="flex flex-col gap-3">
      <ToggleGroup
        aria-label={t("bom.joints.view")}
        value={[view]}
        onValueChange={(value) => {
          const next = VIEWS.find(([v]) => v === value[0])?.[0];
          if (next !== undefined) jointsViewStore.getState().setView(next);
        }}
        spacing={1}
        className="self-start rounded-lg bg-muted p-0.5"
      >
        {VIEWS.map(([value, label]) => (
          <ToggleGroupItem
            key={value}
            value={value}
            size="sm"
            className="h-7 px-2.5 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
          >
            {t(label)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {joints.totalWagos === 0 ? (
        <p className="text-muted-foreground">{t("bom.joints.none")}</p>
      ) : view === "totals" ? (
        <Totals wagos={joints.wagos} />
      ) : view === "box" ? (
        <PerBox bom={bom} plan={plan} />
      ) : (
        <PerCircuit bom={bom} plan={plan} />
      )}
    </div>
  );
}

const VIEWS: readonly (readonly [JointsView, MessageKey])[] = [
  ["totals", "bom.joints.totals"],
  ["box", "bom.joints.perBox"],
  ["circuit", "bom.joints.perCircuit"],
];

/** The Wago sizes in the order every BOM list gives them (screen, Print, CSV). */
export const WAGO_SIZES: readonly WagoSize[] = [5, 3, 2];

/** A Wago by its size: "Wago 5" (no article numbers). */
export const wagoName = (size: WagoSize): string => t("bom.joints.wago", { size });

function Totals({ wagos }: { wagos: Readonly<Record<WagoSize, number>> }) {
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full border-collapse text-[13px]">
        <tbody>
          {WAGO_SIZES.filter((size) => wagos[size] > 0).map((size) => (
            <tr key={size} aria-label={wagoName(size)} className="border-b last:border-0">
              <td className={cn(td, "pl-0")}>
                {wagoName(size)}
                <span className="ml-2 text-xs text-muted-foreground">
                  {t("bom.joints.slots", { n: size })}
                </span>
              </td>
              <td className={cn(td, num, "w-16 pr-0 font-semibold")}>
                {t("bom.joints.qty", { count: wagos[size] })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">{t("bom.joints.note")}</p>
    </div>
  );
}

/** "N", "Traveler 1". */
export const roleName = (j: Joint) =>
  j.traveler === undefined ? t(`cableRole.${j.role}`) : t("bom.joints.traveler", { n: j.traveler });

/** "4 → Wago 5", "7 → Wago 5 + Wago 5, jumper". */
export function amountText(j: Joint): string {
  const sizes = j.wagos.map(wagoName).join(t("bom.joints.and"));
  const wagos =
    j.jumpers === 0
      ? sizes
      : j.jumpers === 1
        ? t("bom.joints.jumper", { wagos: sizes })
        : t("bom.joints.jumpers", { wagos: sizes, count: j.jumpers });
  return t("bom.joints.amount", { conductors: j.conductors, wagos });
}

/** "N 4 → Wago 5". */
const jointText = (j: Joint) => t("bom.joints.joint", { role: roleName(j), amount: amountText(j) });

export const jointsText = (joints: readonly Joint[]) => joints.map(jointText).join(t("bom.joints.separator"));

/** A group's Wagos at a glance: "2× Wago 5 · 1× Wago 3 · 1 jumper". */
function summary(joints: readonly Joint[]): string {
  const count: Record<WagoSize, number> = { 5: 0, 3: 0, 2: 0 };
  let jumpers = 0;
  for (const j of joints) {
    for (const size of j.wagos) count[size] += 1;
    jumpers += j.jumpers;
  }
  return [
    ...WAGO_SIZES.filter((size) => count[size] > 0).map((size) =>
      t("bom.joints.summaryWago", { count: count[size], size }),
    ),
    ...(jumpers === 0
      ? []
      : [jumpers === 1 ? t("bom.joints.summaryJumper") : t("bom.joints.summaryJumpers", { count: jumpers })]),
  ].join(t("bom.joints.separator"));
}

const KIND: Record<BoxKind, MessageKey> = {
  "room-junction": "bom.box.room-junction",
  device: "bom.box.device",
  deep: "bom.box.deep",
  connection: "bom.box.connection",
};

/** A box's name: the Room junction box's, or the device a derived box sits behind. */
export const boxName = (plan: Plan, box: JointBoxRef) => endName(plan, box.deviceId ?? box.boxId);

function PerBox({ bom, plan }: BomSectionProps) {
  const colors = circuitColors(plan);
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  return (
    <div className="flex flex-col divide-y rounded-lg ring-1 ring-border">
      {bom.joints.perBox.map((box) => {
        const name = boxName(plan, box);
        return (
          <div key={box.boxId} role="group" aria-label={name} className="px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="font-medium">{name}</span>
              <span className="text-xs text-muted-foreground">{t(KIND[box.kind])}</span>
              <span className="flex-1" />
              <span className="text-xs font-medium tabular-nums">
                {summary(box.lines.flatMap((l) => l.joints))}
              </span>
            </div>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
              {box.lines.map((line) => {
                const code = label.get(line.circuitId) ?? "?";
                return (
                  <li
                    key={line.circuitId}
                    aria-label={t("bom.joints.line", { name: code, joints: jointsText(line.joints) })}
                    className="flex flex-wrap items-center gap-x-2"
                  >
                    <CircuitChip label={code} color={colors.get(line.circuitId)} />
                    <Joints joints={line.joints} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function PerCircuit({ bom, plan }: BomSectionProps) {
  const colors = circuitColors(plan);
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  return (
    <div className="flex flex-col divide-y rounded-lg ring-1 ring-border">
      {bom.joints.perCircuit.map((circuit) => {
        const code = label.get(circuit.circuitId) ?? "?";
        return (
          <div key={circuit.circuitId} role="group" aria-label={code} className="px-3 py-2">
            <div className="flex items-center gap-2">
              <CircuitChip label={code} color={colors.get(circuit.circuitId)} />
              <span className="flex-1" />
              <span className="text-xs font-medium tabular-nums">
                {summary(circuit.boxes.flatMap((b) => b.joints))}
              </span>
            </div>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
              {circuit.boxes.map((box) => {
                const name = boxName(plan, box);
                return (
                  <li
                    key={box.boxId}
                    aria-label={t("bom.joints.line", { name, joints: jointsText(box.joints) })}
                    className="flex flex-wrap items-center gap-x-2"
                  >
                    <span className="min-w-40 text-foreground/80">{name}</span>
                    <Joints joints={box.joints} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Joints({ joints }: { joints: readonly Joint[] }) {
  return joints.map((j) => (
    <span key={j.id} className="whitespace-nowrap">
      <span className="font-medium text-foreground/80">{roleName(j)}</span> {amountText(j)}
    </span>
  ));
}
