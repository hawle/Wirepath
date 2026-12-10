import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { AddSwitchButton } from "../AddSwitch.tsx";
import { DeviceGlyph } from "../../devices/DeviceGlyph.tsx";
import { t } from "../../messages/t.ts";
import type { WiringSelection } from "./BoxInspector.tsx";
import { boxDropAllowed, deviceDropAllowed, dropOnBox, dropOnDevice, endDrag, startDrag } from "./drag.ts";
import { BoxGlyph } from "./parts.tsx";
import { nameUnder, type DiagramTree, type TreeBox, type TreeCircuit, type TreeDevice } from "./tree.ts";

/*
 * A Circuit's wiring in the Circuits page's docked Inspector (PRD #256 story 39; the Milestone 4
 * Circuit diagram's tree, PRD #172 stories 23-24): its boxes numbered in Feeder / Hub link order
 * ("feeder from the board" on the first), each with its chains (arrows along a Socket chain) and
 * switches, an amber "no switch" tag on a light no switch turns on, or the direct device on its own
 * cable. A box row or a device picks it; box rows drag to reorder, devices drag within their box.
 */

type Guide = "line" | "end" | "none";

export function CircuitWiringList({
  tree,
  c,
  selection,
  onSelect,
}: {
  tree: DiagramTree;
  c: TreeCircuit;
  selection: WiringSelection | null;
  onSelect: (selection: WiringSelection) => void;
}) {
  if (c.direct.length > 0)
    return (
      <div className="flex min-h-8 items-start">
        <Indent guides={["end"]} />
        <span className="flex h-8 w-[104px] shrink-0 items-center text-muted-foreground">
          {t("diagram.ownCable")}
        </span>
        <span className="flex min-h-8 flex-wrap items-center gap-x-3">
          {c.direct.map((d) => (
            <DeviceItem key={d.device.id} device={d} label={d.name} />
          ))}
          <span className="text-xs text-muted-foreground/70">{t("diagram.direct")}</span>
        </span>
      </div>
    );
  if (c.boxes.length === 0) return <p className="leading-8 text-muted-foreground">{t("diagram.empty")}</p>;
  return (
    <ol aria-label={t("diagram.boxList")} className="m-0 list-none p-0">
      {c.boxes.map((box, i) => (
        <BoxRow
          key={box.boxId}
          tree={tree}
          box={box}
          circuit={c}
          circuitId={c.circuit.id}
          selection={selection}
          onSelect={onSelect}
          index={i}
          feeder={i === 0 && tree.boardRoom !== null}
          guides={[i === c.boxes.length - 1 ? "end" : "line"]}
        />
      ))}
    </ol>
  );
}

/** Indent columns, each drawing its guide: on through the row, ending at its middle, or none. */
function Indent({ guides }: { guides: Guide[] }) {
  return (
    <>
      {guides.map((g, i) => (
        <span key={i} className="relative w-5 shrink-0 self-stretch" aria-hidden="true">
          {g !== "none" && (
            <span
              className={cn(
                "absolute top-0 left-[9px] w-px bg-foreground/15",
                g === "line" ? "bottom-0" : "h-4",
              )}
            />
          )}
        </span>
      ))}
    </>
  );
}

function BoxRow({
  tree,
  box,
  circuit,
  circuitId,
  selection,
  onSelect,
  index,
  feeder,
  guides,
}: {
  tree: DiagramTree;
  box: TreeBox;
  circuit: TreeCircuit;
  circuitId: string;
  selection: WiringSelection | null;
  onSelect: (selection: WiringSelection) => void;
  index: number;
  feeder: boolean;
  guides: Guide[];
}) {
  return (
    <li
      aria-label={t("diagram.boxRow", { n: index + 1, box: box.name })}
      aria-current={(selection?.circuitId === circuitId && selection.boxId === box.boxId) || undefined}
      className={cn(
        "flex min-h-8 cursor-pointer items-start rounded-lg pr-2 hover:bg-muted/40",
        selection?.circuitId === circuitId &&
          selection.boxId === box.boxId &&
          selection.kind === "box" &&
          "bg-muted",
      )}
      tabIndex={0}
      draggable
      onDragStart={(e) => startDrag(e, { kind: "box", circuitId, boxId: box.boxId })}
      onDragEnd={endDrag}
      onDragOver={(e) => boxDropAllowed(circuitId, box.boxId) && e.preventDefault()}
      onDrop={(e) => {
        if (!boxDropAllowed(circuitId, box.boxId)) return;
        e.preventDefault();
        dropOnBox(circuit, box.boxId);
      }}
      onClick={() => onSelect({ kind: "box", circuitId, boxId: box.boxId })}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelect({ kind: "box", circuitId, boxId: box.boxId });
        }
      }}
    >
      <Indent guides={guides} />
      <span className="w-[22px] shrink-0 text-center text-xs leading-8 font-semibold text-muted-foreground tabular-nums">
        {index + 1}
      </span>
      <span className="flex h-8 w-[104px] shrink-0 items-center gap-1.5 font-medium">
        <BoxGlyph className="text-foreground/70" />
        <span className="truncate">{box.name}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col py-1.5">
        <span className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1">
          {box.chains.map((chain, ci) => (
            <span key={chain.devices[0]!.device.id} className="inline-flex flex-wrap items-center">
              {ci > 0 && chain.kind === "socket" && (
                <span className="mr-3 h-4 w-px bg-foreground/15" aria-hidden="true" />
              )}
              {chain.devices.map((d, i) => (
                <span key={d.device.id} className="inline-flex items-center">
                  {i > 0 &&
                    (chain.kind === "socket" ? (
                      <span role="img" aria-label={t("diagram.then")} className="mx-1.5 inline-flex">
                        <HugeiconsIcon
                          icon={ArrowRight02Icon}
                          strokeWidth={1.75}
                          className="size-3 text-muted-foreground/60"
                        />
                      </span>
                    ) : (
                      <span className="w-3" />
                    ))}
                  <DeviceItem
                    device={d}
                    label={nameUnder(d, box.spaceId)}
                    unswitched={tree.unswitched.has(d.device.id)}
                    drag={{ circuitId, box }}
                    onSelect={() =>
                      onSelect({ kind: "device", circuitId, boxId: box.boxId, deviceId: d.device.id })
                    }
                  />
                </span>
              ))}
            </span>
          ))}
          {box.switches.map((d) => (
            <DeviceItem
              key={d.device.id}
              device={d}
              label={nameUnder(d, box.spaceId)}
              onSelect={() =>
                onSelect({ kind: "device", circuitId, boxId: box.boxId, deviceId: d.device.id })
              }
            />
          ))}
          {feeder && <span className="text-xs text-muted-foreground/70">{t("diagram.feeder")}</span>}
        </span>
        {box.note !== null && (
          <span className="mt-0.5 ml-[22px] text-xs leading-4 text-muted-foreground">{box.note}</span>
        )}
      </span>
    </li>
  );
}

/** A device in the tree: its plan symbol and name, its room in a tooltip; the amber tag on an unswitched light. */
function DeviceItem({
  device: d,
  label,
  unswitched = false,
  onSelect,
  drag,
}: {
  device: TreeDevice;
  label: string;
  unswitched?: boolean;
  /** Click selects the device in the docked inspector. */
  onSelect?: () => void;
  /** In a box's chain: the device drags, and drops on another device of its box. */
  drag?: { circuitId: string; box: TreeBox };
}) {
  const tip = t(unswitched ? "diagram.deviceNoSwitch" : "diagram.device", {
    device: d.name,
    room: d.roomName,
  });
  return (
    <span className="inline-flex items-center gap-2">
      <Tooltip>
        <TooltipTrigger
          render={
            onSelect === undefined ? (
              <span className="-mx-1 inline-flex h-6 items-center gap-1 rounded-md px-1 whitespace-nowrap text-foreground/80" />
            ) : (
              <button
                type="button"
                draggable={drag !== undefined || undefined}
                onDragStart={(e) =>
                  drag &&
                  startDrag(e, {
                    kind: "device",
                    circuitId: drag.circuitId,
                    boxId: drag.box.boxId,
                    deviceId: d.device.id,
                  })
                }
                onDragEnd={endDrag}
                onDragOver={(e) =>
                  drag && deviceDropAllowed(drag.circuitId, drag.box.boxId, d.device.id) && e.preventDefault()
                }
                onDrop={(e) => {
                  if (!drag || !deviceDropAllowed(drag.circuitId, drag.box.boxId, d.device.id)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  dropOnDevice(drag.circuitId, drag.box, d.device.id);
                }}
                className="-mx-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-1 whitespace-nowrap text-foreground/80 hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect();
                }}
              />
            )
          }
        >
          <DeviceGlyph type={d.type} gangs={d.device.gangs} className="size-[18px]" />
          {label}
        </TooltipTrigger>
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
      {unswitched && (
        <span className="inline-flex h-5 items-center rounded-full bg-warning/15 pl-[7px] text-xs leading-4 font-medium text-warning-foreground dark:bg-warning/20">
          {t("diagram.noSwitch")}
          <span className="mx-1 h-3 w-px bg-warning/40" aria-hidden="true" />
          <AddSwitchButton
            lightIds={[d.device.id]}
            ariaLabel={t("addSwitch.addFor", {
              light: t("diagram.device", { device: d.name, room: d.roomName }),
            })}
            className="-my-px h-5 rounded-l-none rounded-r-full pr-2 pl-0.5 text-warning-foreground hover:bg-warning/20"
          />
        </span>
      )}
    </span>
  );
}
