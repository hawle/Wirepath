import type { DeviceRow, FrameRow } from "@wirepath/engine";
import { cn } from "@/lib/utils";
import { t, type MessageKey } from "../messages/t.ts";
import type { BomSectionProps } from "./sections.tsx";
import { num, td, th } from "./table.ts";

/**
 * The Boxes and devices section (PRD #256 story 19): the boxes to buy by kind (a Device or Deep
 * box per gang), then the sockets by gang count, the switches by kind, the light outlets, and the
 * IP44 items as rows of their own, each with what it is (frame + inserts, no fittings).
 */
export function DevicesSection({ bom }: BomSectionProps) {
  const { boxes, frames, devices } = bom.devices;
  if (boxes.length === 0 && devices.length === 0)
    return <p className="text-muted-foreground">{t("bom.devices.none")}</p>;
  return (
    <div className="flex flex-col gap-4">
      <ItemTable
        label={t("bom.devices.boxes")}
        rows={boxes.map((b) => ({
          key: b.kind,
          name: t(`bom.box.${b.kind}`),
          note: t(`bom.devices.boxNote.${b.kind}`),
          count: b.count,
        }))}
      />
      <ItemTable
        label={t("bom.devices.frames")}
        rows={frames.map((f) => ({
          key: frameKey(f),
          name: frameName(f),
          note: t("bom.devices.frameNote"),
          count: f.count,
        }))}
      />
      <ItemTable
        label={t("bom.devices.devices")}
        rows={devices.map((d) => ({
          key: `${d.kind}|${d.variant}|${d.gangs}|${d.ip44}`,
          name: deviceName(d),
          note: t(NOTE[d.kind]),
          count: d.count,
        }))}
      />
    </div>
  );
}

/** "Frame, 1 position", "Frame, 2 positions", "Vertical frame, 2 positions, IP44". */
export function frameName(row: FrameRow): string {
  const base =
    row.orientation === "vertical"
      ? t("bom.devices.frameVertical", { n: row.positions })
      : row.positions === 1
        ? t("bom.devices.frame.one")
        : t("bom.devices.frame.many", { n: row.positions });
  return row.ip44 ? [base, t("bom.devices.ip44")].join(t("bom.devices.separator")) : base;
}

export const frameKey = (row: FrameRow) => `${row.positions}|${row.orientation}|${row.ip44}`;

const NOTE: Record<DeviceRow["kind"], MessageKey> = {
  socket: "bom.devices.note.socket",
  switch: "bom.devices.note.switch",
  light: "bom.devices.note.light",
};

/** "Socket, 2-gang", "Two-way switch", "Light outlet, IP44". */
export function deviceName(row: DeviceRow): string {
  const gangs = row.gangs > 1 ? t("bom.devices.gangs", { n: row.gangs }) : undefined;
  const base =
    row.kind === "socket"
      ? t("bom.devices.socket")
      : row.kind === "light"
        ? t("bom.devices.lightOutlet")
        : row.variant === "pushbutton"
          ? t("bom.devices.pushbutton")
          : row.variant === "intermediate"
            ? t("bom.devices.intermediate")
            : row.variant === "two-way"
              ? t("bom.devices.twoWay")
              : t("bom.devices.switch");
  // A plain switch or socket always names its gangs ("Switch, 1-gang"); the other kinds only past one.
  const gangText =
    row.variant === "gang"
      ? t("bom.devices.gangs", { n: row.gangs })
      : row.kind === "light"
        ? undefined
        : gangs;
  return [base, gangText, row.ip44 ? t("bom.devices.ip44") : undefined]
    .filter((part) => part !== undefined)
    .join(t("bom.devices.separator"));
}

interface Item {
  readonly key: string;
  readonly name: string;
  readonly note: string;
  readonly count: number;
}

function ItemTable({ label, rows }: { label: string; rows: readonly Item[] }) {
  if (rows.length === 0) return null;
  return (
    <table aria-label={label} className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b">
          <th className={th}>{label}</th>
          <th className={cn(th, "text-right")}>{t("bom.devices.qty")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} aria-label={row.name} className="border-b last:border-0 hover:bg-muted/40">
            <td className={td}>
              {row.name}
              <span className="ml-2 text-xs text-muted-foreground">{row.note}</span>
            </td>
            <td className={cn(td, num, "w-16 font-semibold")}>
              {t("bom.devices.count", { count: row.count })}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
