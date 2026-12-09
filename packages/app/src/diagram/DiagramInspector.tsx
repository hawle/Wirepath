import type { Plan } from "@wirepath/engine";
import { ArrowDown02Icon, ArrowRight02Icon, ArrowUp02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { AddSwitchButton } from "../circuits/AddSwitch.tsx";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { BoxMap } from "./BoxMap.tsx";
import { JointsSection } from "../prototypeProtection/ui.tsx";
import { BoxGlyph } from "./parts.tsx";
import { nameUnder, type DiagramTree, type TreeBox, type TreeCircuit, type TreeDevice } from "./tree.ts";

/*
 * The Circuit diagram's docked inspector (PRD #172 story 25). A box: what is in it, its Switch
 * links, where it is on the plan, Move up / down, and Remove box for one the user placed. A
 * device in a chain: Move earlier / later and Start a new chain here. Every button is one Plan edit.
 */

export type DiagramSelection =
  | { kind: "box"; circuitId: string; boxId: string }
  | { kind: "device"; circuitId: string; boxId: string; deviceId: string };

const edit = (e: Parameters<ReturnType<typeof sessionStore.getState>["applyEdit"]>[0]) =>
  sessionStore.getState().applyEdit(e);

export function DiagramInspector({
  plan,
  tree,
  selection,
  onSelect,
  onEditLinks,
}: {
  plan: Plan;
  tree: DiagramTree;
  selection: DiagramSelection | null;
  onSelect: (selection: DiagramSelection | null) => void;
  onEditLinks: (circuitId: string) => void;
}) {
  const circuit = tree.circuits.find((c) => c.circuit.id === selection?.circuitId);
  const index = circuit?.boxes.findIndex((b) => b.boxId === selection?.boxId) ?? -1;
  const box = circuit === undefined || index < 0 ? undefined : circuit.boxes[index];
  const close = () => onSelect(null);
  let content: ReactNode = null;
  if (selection !== null && circuit !== undefined && box !== undefined) {
    content =
      selection.kind === "box" ? (
        <BoxPanel
          plan={plan}
          tree={tree}
          circuit={circuit}
          box={box}
          index={index}
          onSelect={onSelect}
          onEditLinks={onEditLinks}
          onClose={close}
        />
      ) : (
        <DevicePanel plan={plan} circuit={circuit} box={box} deviceId={selection.deviceId} onClose={close} />
      );
  }
  return (
    <aside
      aria-label={t("diagram.inspector")}
      className="flex min-h-0 flex-col overflow-y-auto border-l bg-background"
    >
      {content ?? (
        <Empty className="m-4 flex-none border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("diagram.inspectorEmptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("diagram.inspectorEmpty")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </aside>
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
        aria-label={t("diagram.close")}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
      </Button>
    </header>
  );
}

function PinTag({ circuitId }: { circuitId: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-6 text-xs"
      onClick={() => edit({ type: "unpinOrder", circuitId })}
    >
      {t("diagram.orderUnpin")}
    </Button>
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
  tree: DiagramTree;
  circuit: TreeCircuit;
  box: TreeBox;
  index: number;
  onSelect: (selection: DiagramSelection | null) => void;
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
  const title = box.placed ? t("diagram.boxPlaced", { box: box.name }) : box.name;
  return (
    <>
      <Head
        icon={<BoxGlyph className="size-5" />}
        title={title}
        meta={t("diagram.boxMeta", {
          circuit: `${circuit.circuit.label} ${circuit.summary.name}`,
          n: index + 1,
          total: circuit.boxes.length,
        })}
        action={circuit.circuit.pinnedOrder === undefined ? undefined : <PinTag circuitId={circuitId} />}
        onClose={onClose}
      />
      <Section title={t("diagram.inBox")}>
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
            ? t("diagram.fedBoard")
            : t("diagram.fedBox", { box: previous.name, n: index })}{" "}
          {box.placed ? t("diagram.placedBy") : t("diagram.suggested")}
        </p>
      </Section>
      {showLinks && (
        <Section title={t("diagram.switchLinks")}>
          <div className="flex flex-col gap-1.5">
            {links.map((l) => (
              <LinkRow
                key={`${l.switchId}:${l.gang}`}
                from={`${nameOf(l.switchId)}${(everyone.get(l.switchId)?.gangs ?? 1) > 1 ? `, ${t("diagram.gangWord", { gang: l.gang })}` : ""}`}
                to={l.lightIds.length > 0 ? l.lightIds.map(nameOf).join(", ") : t("diagram.linkNone")}
                warn={l.lightIds.length === 0}
              />
            ))}
            {unswitched.map((d) => (
              <div key={d.device.id} className="flex items-start justify-between gap-2">
                <LinkRow from={nameUnder(d, box.spaceId)} to={t("diagram.linkNoSwitch")} warn />
                <AddSwitchButton
                  lightIds={[d.device.id]}
                  ariaLabel={t("addSwitch.addFor", {
                    light: t("diagram.device", { device: d.name, room: d.roomName }),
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
              {t("diagram.editLinks")}
            </Button>
          </div>
        </Section>
      )}
      {/* PROTOTYPE (#233): the Joints in this box. */}
      <JointsSection
        devices={devices.filter((d) => d.type.kind !== "switch").length}
        circuitLights={circuit.summary.feeds === "lights"}
      />
      <Section title={t("diagram.onPlan")}>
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
          {t("diagram.moveUp")}
        </Button>
        <Button
          variant="outline"
          className="h-8 text-[13px]"
          disabled={index === circuit.boxes.length - 1}
          onClick={() => move(index + 1)}
        >
          <HugeiconsIcon icon={ArrowDown02Icon} strokeWidth={1.75} data-icon="inline-start" />
          {t("diagram.moveDown")}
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
            {t("diagram.removeBox")}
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
        meta={t("diagram.deviceMeta", {
          room: device.roomName,
          circuit: `${circuit.circuit.label} ${circuit.summary.name}`,
          box: box.name,
        })}
        action={circuit.circuit.pinnedOrder === undefined ? undefined : <PinTag circuitId={circuitId} />}
        onClose={onClose}
      />
      {chain !== undefined && (
        <Section title={t("diagram.chainHeading")}>
          <p className="text-xs leading-4 text-muted-foreground">
            {t("diagram.chainPosition", { n: position + 1, total })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="h-8 text-[13px]"
              disabled={position === 0}
              onClick={() => move(chainIndex, position - 1)}
            >
              <HugeiconsIcon icon={ArrowUp02Icon} strokeWidth={1.75} data-icon="inline-start" />
              {t("diagram.earlier")}
            </Button>
            <Button
              variant="outline"
              className="h-8 text-[13px]"
              disabled={position === total - 1}
              onClick={() => move(chainIndex, position + 1)}
            >
              <HugeiconsIcon icon={ArrowDown02Icon} strokeWidth={1.75} data-icon="inline-start" />
              {t("diagram.later")}
            </Button>
            {chain.kind === "socket" && position > 0 && (
              <Button
                variant="outline"
                className="h-8 text-[13px]"
                onClick={() => edit({ type: "splitChain", circuitId, deviceId })}
              >
                {t("diagram.newChain")}
              </Button>
            )}
          </div>
          <p className="text-xs leading-4 text-muted-foreground">{t("diagram.chainHelp")}</p>
        </Section>
      )}
      <Section title={t("diagram.onPlan")}>
        <BoxMap plan={plan} spaceId={device.device.spaceId} boxId={box.boxId} deviceIds={[deviceId]} />
      </Section>
    </>
  );
}
