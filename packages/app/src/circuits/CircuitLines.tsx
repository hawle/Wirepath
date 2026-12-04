import { circuitWiring, type Plan } from "@wirepath/engine";
import { devicePosition } from "../devices/geometry.ts";
import { t } from "../messages/t.ts";

type Pt = { x: number; y: number };

/*
 * The Circuit edit dialog map's overlay (PRD #172: "keeps the straight box-to-box lines"): the
 * Feeder and Hub links as straight lines from the board through the boxes in cable order, thin
 * lines from each box along its chains and to its switches, and the Room junction boxes. Read
 * from the Plan's Cables (`circuitWiring`); only what is on the shown Level is drawn.
 */
export function CircuitLines({
  plan,
  circuitId,
  levelId,
  unit,
}: {
  plan: Plan;
  circuitId: string;
  levelId: string;
  /** One "pixel" of the map, in mm. */
  unit: number;
}) {
  const wiring = circuitWiring(plan, circuitId);
  if (wiring === undefined) return null;
  const spaces = new Map(plan.spaces.map((s) => [s.id, s]));
  const onLevel = (spaceId: string) => spaces.get(spaceId)?.levelId === levelId;
  const boxes = new Map(plan.boxes.filter((b) => onLevel(b.spaceId)).map((b) => [b.id, b]));
  const deviceAt = (id: string): Pt | null => {
    const device = plan.devices.find((d) => d.id === id);
    return device === undefined || !onLevel(device.spaceId) ? null : devicePosition(plan, device);
  };
  const at = (id: string): Pt | null => boxes.get(id)?.position ?? deviceAt(id);
  const boxName = (id: string) =>
    t("circuits.map.box", { room: spaces.get(boxes.get(id)?.spaceId ?? "")?.name ?? "" });
  const board = plan.devices.find(
    (d) => plan.catalog.deviceTypes.find((x) => x.id === d.type)?.kind === "board",
  );

  const links = wiring.boxIds.flatMap((boxId, i) => {
    const from = i === 0 ? (board === undefined ? null : deviceAt(board.id)) : at(wiring.boxIds[i - 1]!);
    const to = at(boxId);
    if (from === null || to === null) return [];
    const label =
      i === 0
        ? t("circuits.map.feeder", { box: boxName(boxId) })
        : t("circuits.map.hubLink", { box: boxName(boxId) });
    return [{ key: boxId, from, to, label }];
  });
  const hops = [
    ...wiring.chains.flatMap((chain) =>
      [chain.boxId, ...chain.deviceIds].slice(0, -1).map((from, i) => ({ from, to: chain.deviceIds[i]! })),
    ),
    ...wiring.switches.map((s) => ({ from: s.boxId, to: s.deviceId })),
  ].flatMap(({ from, to }) => {
    const a = at(from);
    const b = at(to);
    return a === null || b === null ? [] : [{ key: `${from}>${to}`, a, b }];
  });
  const size = unit * 3;
  return (
    <g className="pointer-events-none">
      {hops.map(({ key, a, b }) => (
        <line
          key={key}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          aria-hidden="true"
          className="stroke-muted-foreground/60"
          strokeWidth={unit * 0.6}
          strokeDasharray={`${unit * 1.5} ${unit * 1.2}`}
        />
      ))}
      {links.map(({ key, from, to, label }) => (
        <line
          key={key}
          x1={from.x}
          y1={from.y}
          x2={to.x}
          y2={to.y}
          role="img"
          aria-label={label}
          className="stroke-foreground"
          strokeWidth={unit * 0.8}
          strokeLinecap="round"
        />
      ))}
      {wiring.boxIds.flatMap((boxId) => {
        const box = boxes.get(boxId);
        if (box === undefined) return [];
        return [
          <rect
            key={boxId}
            x={box.position.x - size / 2}
            y={box.position.y - size / 2}
            width={size}
            height={size}
            rx={unit * 0.6}
            role="img"
            aria-label={boxName(boxId)}
            className="fill-background stroke-foreground"
            strokeWidth={unit * 0.8}
          />,
        ];
      })}
    </g>
  );
}
