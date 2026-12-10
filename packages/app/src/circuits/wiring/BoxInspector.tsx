import type { Plan } from "@wirepath/engine";
import { ArrowDown02Icon, ArrowRight02Icon, ArrowUp02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AddSwitchButton } from "../AddSwitch.tsx";
import { DeviceGlyph } from "../../devices/DeviceGlyph.tsx";
import { t } from "../../messages/t.ts";
import { sessionStore } from "../../session/store.ts";
import { LockToggle } from "../../ui/LockToggle.tsx";
import { BoxMap } from "./BoxMap.tsx";
import { BoxGlyph } from "./parts.tsx";
import { nameUnder, type WiringTree, type TreeBox, type TreeCircuit, type TreeDevice } from "./tree.ts";

/*
 * The Circuits page's Inspector for a box or a device of a Circuit's wiring (PRD #256 story 39, from
 * the Milestone 4 Circuit diagram, PRD #172 story 25). A box: what is in it, its Switch links,
 * where it is on the plan, Move up / down, and Remove box for one the user placed. A device in a
 * chain: Move earlier / later and Start a new chain here. The padlock in the head is the Circuit's
 * wiring order. Every button is one Plan edit.
 */

export type WiringSelection =
  | { kind: "box"; circuitId: string; boxId: string }
  | { kind: "device"; circuitId: string; boxId: string; deviceId: string };

const edit = (e: Parameters<ReturnType<typeof sessionStore.getState>["applyEdit"]>[0]) =>
  sessionStore.getState().applyEdit(e);

/** The picked box's or device's panel; null when it is gone (an Undo, a re-split). */
export function WiringPanel({
  plan,
  tree,
  selection,
  onSelect,
  onEditLinks,
  onClose,
}: {
  plan: Plan;
  tree: WiringTree;
  selection: WiringSelection;
  onSelect: (selection: WiringSelection | null) => void;
  onEditLinks: (circuitId: string) => void;
  onClose: () => void;
}) {
  const circuit = tree.circuits.find((c) => c.circuit.id === selection.circuitId);
  const index = circuit?.boxes.findIndex((b) => b.boxId === selection.boxId) ?? -1;
  const box = circuit === undefined || index < 0 ? undefined : circuit.boxes[index];
  if (circuit === undefined || box === undefined) return null;
  return selection.kind === "box" ? (
    <BoxPanel
      plan={plan}
      tree={tree}
      circuit={circuit}
      box={box}
      index={index}
      onSelect={onSelect}
      onEditLinks={onEditLinks}
      onClose={onClose}
    />
  ) : (
    <DevicePanel plan={plan} circuit={circuit} box={box} deviceId={selection.deviceId} onClose={onClose} />
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border-b px-4 py-3.5">
      <h3 className="text-xs leading-4 font-semibold text-foreground/80">{title}</h3>
      {children}
    </section>
  );
}

function Head({
  icon,
  title,
  meta,
  action,
  onClose,
}: {
  icon: ReactNode;
  title: string;
  meta: string;
  action?: ReactNode;
  onClose: () => void;
}) {
  return (
    <header className="flex items-start gap-2.5 border-b px-4 pt-4 pb-3.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm leading-5 font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</p>
      </div>
      {action}
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground"
        onClick={onClose}
        aria-label={t("wiring.close")}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
      </Button>
    </header>
  );
}

/** The Circuit's wiring order: closed padlock when the user set it, open when it is proposed. */
export function OrderLock({ circuit }: { circuit: TreeCircuit }) {
  const circuitId = circuit.circuit.id;
  return (
    <LockToggle
      locked={circuit.circuit.lockedOrder !== undefined}
      onLock={() => edit({ type: "lockOrder", circuitId })}
      onUnlock={() => edit({ type: "unlockOrder", circuitId })}
      lockLabel={t("wiring.orderLock")}
      unlockLabel={t("wiring.orderUnlock")}
      lockedTip={t("wiring.orderLockedTip")}
      unlockedTip={t("wiring.orderUnlockedTip")}
    />
  );
}

const devicesOf = (box: TreeBox): TreeDevice[] => [...box.chains.flatMap((c) => c.devices), ...box.switches];

function BoxPanel({
  plan,
  tree,
  circuit,
  box,
  index,
  onSelect,
  onEditLinks,
  onClose,
}: {
  plan: Plan;
  tree: WiringTree;
  circuit: TreeCircuit;
  box: TreeBox;
  index: number;
  onSelect: (selection: WiringSelection | null) => void;
  onEditLinks: (circuitId: string) => void;
  onClose: () => void;
}) {
  const circuitId = circuit.circuit.id;
  const devices = devicesOf(box);
  const previous = circuit.boxes[index - 1];
  const lights = box.chains.filter((c) => c.kind === "light").flatMap((c) => c.devices);
  const lightIds = new Set(lights.map((d) => d.device.id));
  const everyone = new Map(
    tree.circuits.flatMap((c) => c.boxes.flatMap(devicesOf)).map((d) => [d.device.id, d]),
  );
  const nameOf = (id: string) => {
    const d = everyone.get(id);
    return d === undefined ? id : nameUnder(d, box.spaceId);
  };
  // The gangs that turn this box's lights on, and this box's own switches' gangs.
  const gangs = plan.switchedOutputs.flatMap((o) =>
    o.switches
      .filter(
        (s) =>
          o.lightIds.some((id) => lightIds.has(id)) || box.switches.some((x) => x.device.id === s.deviceId),
      )
      .map((s) => ({ switchId: s.deviceId, gang: s.gang, lightIds: o.lightIds })),
  );
  const unlinked = box.switches.flatMap((sw) =>
    Array.from({ length: sw.gangs }, (_, i) => i + 1)
      .filter((g) => !gangs.some((x) => x.switchId === sw.device.id && x.gang === g))
      .map((g) => ({ switchId: sw.device.id, gang: g, lightIds: [] as string[] })),
  );
  const unswitched = lights.filter((d) => tree.unswitched.has(d.device.id));
  const links = [...gangs, ...unlinked];
  const showLinks = circuit.summary.feeds === "lights" && (links.length > 0 || unswitched.length > 0);
  const move = (to: number) => edit({ type: "moveBox", circuitId, boxId: box.boxId, index: to });
  const title = box.placed ? t("wiring.boxPlaced", { box: box.name }) : box.name;
  return (
    <>
      <Head
        icon={<BoxGlyph className="size-5" />}
        title={title}
        meta={t("wiring.boxMeta", {
          circuit: `${circuit.circuit.label} ${circuit.summary.name}`,
          n: index + 1,
          total: circuit.boxes.length,
        })}
        action={<OrderLock circuit={circuit} />}
        onClose={onClose}
      />
      <Section title={t("wiring.inBox")}>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {devices.map((d) => (
            <button
              key={d.device.id}
              type="button"
              className="-mx-1 flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1 text-left hover:bg-muted"
              onClick={() => onSelect({ kind: "device", circuitId, boxId: box.boxId, deviceId: d.device.id })}
            >
              <DeviceGlyph type={d.type} gangs={d.device.gangs} className="size-[18px] shrink-0" />
              <span className="truncate">{nameUnder(d, box.spaceId)}</span>
            </button>
          ))}
        </div>
        <p className="text-xs leading-4 text-muted-foreground">
          {previous === undefined
            ? t("wiring.fedBoard")
            : t("wiring.fedBox", { box: previous.name, n: index })}{" "}
          {box.placed ? t("wiring.placedBy") : t("wiring.suggested")}
        </p>
      </Section>
      {showLinks && (
        <Section title={t("wiring.switchLinks")}>
          <div className="flex flex-col gap-1.5">
            {links.map((l) => (
              <LinkRow
                key={`${l.switchId}:${l.gang}`}
                from={
                  (everyone.get(l.switchId)?.gangs ?? 1) > 1
                    ? t("wiring.switchGang", { name: nameOf(l.switchId), gang: l.gang })
                    : nameOf(l.switchId)
                }
                to={
                  l.lightIds.length > 0 ? l.lightIds.map(nameOf).join(t("list.comma")) : t("wiring.linkNone")
                }
                warn={l.lightIds.length === 0}
              />
            ))}
            {unswitched.map((d) => (
              <div key={d.device.id} className="flex items-start justify-between gap-2">
                <LinkRow from={nameUnder(d, box.spaceId)} to={t("wiring.linkNoSwitch")} warn />
                <AddSwitchButton
                  lightIds={[d.device.id]}
                  ariaLabel={t("addSwitch.addFor", {
                    light: t("wiring.device", { device: d.name, room: d.roomName }),
                  })}
                  className="-my-0.5 border bg-background shadow-xs hover:bg-muted"
                />
              </div>
            ))}
            <Button
              variant="outline"
              className="h-8 self-start text-[13px]"
              onClick={() => onEditLinks(circuitId)}
            >
              {t("wiring.editLinks")}
            </Button>
          </div>
        </Section>
      )}
      <Section title={t("wiring.onPlan")}>
        <BoxMap
          plan={plan}
          spaceId={box.spaceId}
          boxId={box.boxId}
          deviceIds={devices.map((d) => d.device.id)}
        />
      </Section>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          disabled={index === 0}
          onClick={() => move(index - 1)}
        >
          <HugeiconsIcon icon={ArrowUp02Icon} strokeWidth={1.75} data-icon="inline-start" />
          {t("wiring.moveUp")}
        </Button>
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          disabled={index === circuit.boxes.length - 1}
          onClick={() => move(index + 1)}
        >
          <HugeiconsIcon icon={ArrowDown02Icon} strokeWidth={1.75} data-icon="inline-start" />
          {t("wiring.moveDown")}
        </Button>
        {box.placed && (
          <Button
            variant="destructive"
            className="h-8 text-[13px]"
            onClick={() => {
              onSelect(null);
              edit({ type: "removeBox", boxId: box.boxId });
            }}
          >
            {t("wiring.removeBox")}
          </Button>
        )}
      </div>
    </>
  );
}

function LinkRow({ from, to, warn = false }: { from: string; to: string; warn?: boolean }) {
  return (
    <div className="flex items-start gap-2 text-foreground/80">
      <span className="w-[5.5rem] shrink-0 font-medium text-foreground">{from}</span>
      <HugeiconsIcon
        icon={ArrowRight02Icon}
        strokeWidth={1.75}
        className="mt-1 size-3 shrink-0 text-muted-foreground/60"
      />
      <span className={cn(warn && "text-warning-foreground")}>{to}</span>
    </div>
  );
}

function DevicePanel({
  plan,
  circuit,
  box,
  deviceId,
  onClose,
}: {
  plan: Plan;
  circuit: TreeCircuit;
  box: TreeBox;
  deviceId: string;
  onClose: () => void;
}) {
  const circuitId = circuit.circuit.id;
  const chainIndex = box.chains.findIndex((c) => c.devices.some((d) => d.device.id === deviceId));
  const chain = box.chains[chainIndex];
  const device =
    chain?.devices.find((d) => d.device.id === deviceId) ??
    box.switches.find((d) => d.device.id === deviceId);
  if (device === undefined) return null;
  const position = chain === undefined ? -1 : chain.devices.indexOf(device);
  const total = chain?.devices.length ?? 0;
  const move = (chainTo: number, index: number) =>
    edit({ type: "moveChainDevice", circuitId, deviceId, chain: chainTo, index });
  return (
    <>
      <Head
        icon={<DeviceGlyph type={device.type} gangs={device.device.gangs} className="size-5" />}
        title={nameUnder(device, device.device.spaceId)}
        meta={t("wiring.deviceMeta", {
          room: device.roomName,
          circuit: `${circuit.circuit.label} ${circuit.summary.name}`,
          box: box.name,
        })}
        action={<OrderLock circuit={circuit} />}
        onClose={onClose}
      />
      {chain !== undefined && (
        <Section title={t("wiring.chainHeading")}>
          <p className="text-xs leading-4 text-muted-foreground">
            {t("wiring.chainPosition", { n: position + 1, total })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="h-8 text-[13px]"
              disabled={position === 0}
              onClick={() => move(chainIndex, position - 1)}
            >
              <HugeiconsIcon icon={ArrowUp02Icon} strokeWidth={1.75} data-icon="inline-start" />
              {t("wiring.earlier")}
            </Button>
            <Button
              variant="outline"
              className="h-8 text-[13px]"
              disabled={position === total - 1}
              onClick={() => move(chainIndex, position + 1)}
            >
              <HugeiconsIcon icon={ArrowDown02Icon} strokeWidth={1.75} data-icon="inline-start" />
              {t("wiring.later")}
            </Button>
            {chain.kind === "socket" && position > 0 && (
              <Button
                variant="outline"
                className="h-8 text-[13px]"
                onClick={() => edit({ type: "splitChain", circuitId, deviceId })}
              >
                {t("wiring.newChain")}
              </Button>
            )}
          </div>
          <p className="text-xs leading-4 text-muted-foreground">{t("wiring.chainHelp")}</p>
        </Section>
      )}
      <Section title={t("wiring.onPlan")}>
        <BoxMap plan={plan} spaceId={device.device.spaceId} boxId={box.boxId} deviceIds={[deviceId]} />
      </Section>
    </>
  );
}
