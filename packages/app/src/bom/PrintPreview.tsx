import { PrinterIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Bom, Plan } from "@wirepath/engine";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { meterName } from "../circuits/protection.ts";
import { t } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { deviceName, frameKey, frameName } from "./DevicesSection.tsx";
import { boxName, jointsText, WAGO_SIZES, wagoName } from "./JointsSection.tsx";
import { inLayer, PrintPlan, type PlanLayer } from "./PrintPlan.tsx";
import { partName } from "./ProtectionSection.tsx";
import { buyHint, circuitLabels, drillText, metres, sticksText, tenths } from "./format.ts";
import {
  calcText,
  cablesText,
  conduitText,
  fillText,
  gradeText,
  placeText,
  segmentNo,
} from "./segmentText.ts";

/*
 * Print (#234, #276): an A4 preview of the BOM, then the browser prints it. Always light, on
 * paper: the sheets use fixed colours, and the print stylesheet (styles/app.css, `#bom-print`)
 * hides the rest of the app. Pages: the shopping list, the parts, Joints per box (optional), the
 * Segments table, a plan per Level (attic runs, then runs in the rooms) and the cut list.
 */

/** Rows per sheet of the long tables, so the footer's page numbers hold on paper. */
const SEGMENT_ROWS = 28;
const CUT_ROWS = 36;

interface Sheet {
  readonly title: string;
  readonly body: ReactNode;
}

const pth = "border-b border-neutral-400 py-1 pr-2 text-left text-[8.5pt] font-semibold text-neutral-600";
const ptd = "border-b border-neutral-200 py-1 pr-2 align-top";
const right = "text-right tabular-nums";
const tick = <td className={cn(ptd, "w-8")}>☐</td>;

const chunks = <T,>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.max(1, Math.ceil(items.length / size)) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="mb-1 text-[11pt] font-semibold">{children}</h2>
);

function shopping(plan: Plan, bom: Bom, date: string): ReactNode {
  const unrouted = bom.unrouted;
  return (
    <>
      <header className="mb-5 flex items-end justify-between border-b-2 border-neutral-900 pb-2">
        <div>
          <p className="text-[8.5pt] tracking-wide text-neutral-500 uppercase">{t("bom.print.kicker")}</p>
          <h1 className="text-[18pt] leading-tight font-semibold">{plan.name}</h1>
        </div>
        <p className="text-right text-[8.5pt] text-neutral-500">
          {date}
          <br />
          {t("bom.print.source")}
        </p>
      </header>
      {unrouted.length > 0 && (
        <p className="mb-4 border border-neutral-900 px-2 py-1.5 text-[9pt]">
          {t("bom.print.notCounted", {
            count: unrouted.length,
            cables: unrouted
              .map((c) => t("bom.ends", { from: endName(plan, c.from), to: endName(plan, c.to) }))
              .join(t("list.semicolon")),
          })}
        </p>
      )}
      <H2>{t("bom.cable")}</H2>
      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr>
            <th className={pth}>{t("bom.cable.type")}</th>
            <th className={cn(pth, "text-right")}>{t("bom.cable.pieces")}</th>
            <th className={cn(pth, "text-right")}>{t("bom.cable.needed")}</th>
            <th className={pth}>{t("bom.print.buy")}</th>
            <th className={pth} />
          </tr>
        </thead>
        <tbody>
          {bom.cable.types.map((c) => (
            <tr key={`${c.typeId}|${c.colour ?? ""}`} aria-label={c.name}>
              <td className={ptd}>{c.name}</td>
              <td className={cn(ptd, right)}>{c.pieces.length}</td>
              <td className={cn(ptd, right, "font-semibold")}>{metres(c.metres)}</td>
              <td className={ptd}>{buyHint(c)}</td>
              {tick}
            </tr>
          ))}
        </tbody>
      </table>
      <H2>{t("bom.conduit")}</H2>
      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr>
            <th className={pth}>{t("bom.conduit.diameter")}</th>
            <th className={cn(pth, "text-right")}>{t("bom.conduit.needed")}</th>
            <th className={pth}>{t("bom.conduit.buy")}</th>
            <th className={pth} />
          </tr>
        </thead>
        <tbody>
          {bom.conduit.types.map((c) => {
            const size = t("bom.conduit.size", { nominal: c.nominalMm });
            return (
              <tr key={c.typeId} aria-label={`${size} ${gradeText(c.duty)}`}>
                <td className={ptd}>
                  {size} <span className="text-neutral-500">{gradeText(c.duty)}</span>
                </td>
                <td className={cn(ptd, right, "font-semibold")}>{metres(c.metres)}</td>
                <td className={ptd}>{sticksText(c)}</td>
                {tick}
              </tr>
            );
          })}
        </tbody>
      </table>
      <H2>{t("bom.drills")}</H2>
      <table className="w-full border-collapse">
        <tbody>
          {bom.drills.rows.map((r) => (
            <tr key={`${r.kind}|${r.drillMm}`}>
              <td className={ptd}>{t(`bom.drills.kind.${r.kind}`)}</td>
              <td className={ptd}>{drillText(r)}</td>
              <td className={cn(ptd, right, "font-semibold")}>{t("bom.drills.times", { count: r.holes })}</td>
              {tick}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function parts(bom: Bom): ReactNode {
  const group = (title: string, rows: { key: string; name: string; qty: string }[]) =>
    rows.length === 0 ? null : (
      <div key={title} className="break-inside-avoid">
        <h3 className="mb-0.5 text-[9pt] font-semibold text-neutral-600">{title}</h3>
        <table className="w-full border-collapse">
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className={ptd}>{r.name}</td>
                <td className={cn(ptd, right, "w-12 font-semibold")}>{r.qty}</td>
                {tick}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  const w = bom.joints.wagos;
  return (
    <div className="grid grid-cols-2 gap-x-8 gap-y-4">
      {group(
        t("bom.devices.boxes"),
        bom.devices.boxes.map((b) => ({
          key: b.kind,
          name: t(`bom.box.${b.kind}`),
          qty: t("bom.devices.count", { count: b.count }),
        })),
      )}
      {group(
        t("bom.devices.frames"),
        bom.devices.frames.map((f) => ({
          key: frameKey(f),
          name: frameName(f),
          qty: t("bom.devices.count", { count: f.count }),
        })),
      )}
      {group(
        t("bom.devices.devices"),
        bom.devices.devices.map((d) => ({
          key: `${d.kind}|${d.variant}|${d.gangs}|${d.ip44}`,
          name: deviceName(d),
          qty: t("bom.devices.count", { count: d.count }),
        })),
      )}
      {group(
        t("bom.joints.wagos"),
        WAGO_SIZES.flatMap((size) =>
          w[size] === 0
            ? []
            : [
                {
                  key: String(size),
                  name: wagoName(size),
                  qty: t("bom.joints.qty", { count: w[size] }),
                },
              ],
        ),
      )}
      {bom.protection.meters.map((m) =>
        group(
          t("bom.protection.meter", { meter: meterName(m.meterId) }),
          m.parts.map((p) => ({
            key: `${p.kind} ${partName(p)}`,
            name: partName(p),
            qty: t("bom.protection.count1", { count: p.count }),
          })),
        ),
      )}
    </div>
  );
}

function jointsPerBox(bom: Bom, plan: Plan): ReactNode {
  const label = circuitLabels(plan);
  return (
    <table className="w-full border-collapse text-[9pt]">
      <thead>
        <tr>
          <th className={pth}>{t("bom.joints.perBox")}</th>
          <th className={pth}>{t("bom.print.circuit")}</th>
          <th className={pth}>{t("bom.joints")}</th>
        </tr>
      </thead>
      <tbody>
        {bom.joints.perBox.flatMap((box) =>
          box.lines.map((line, i) => (
            <tr key={`${box.boxId}|${line.circuitId}`} className="break-inside-avoid">
              <td className={ptd}>{i === 0 ? boxName(plan, box) : ""}</td>
              <td className={cn(ptd, "font-semibold")}>
                {label.get(line.circuitId) ?? t("bom.print.unknownCircuit")}
              </td>
              <td className={ptd}>{jointsText(line.joints)}</td>
            </tr>
          )),
        )}
      </tbody>
    </table>
  );
}

function segmentRows(bom: Bom, plan: Plan, rows: Bom["segments"]["segments"]): ReactNode {
  return (
    <table className="w-full border-collapse text-[8.5pt]">
      <thead>
        <tr>
          <th className={pth}>{t("bom.segments.number")}</th>
          <th className={pth}>{t("bom.segments.place")}</th>
          <th className={cn(pth, "text-right")}>{t("bom.segments.length")}</th>
          <th className={pth}>{t("bom.segments.cables")}</th>
          <th className={pth}>{t("bom.segments.conduit")}</th>
          <th className={cn(pth, "text-right")}>{t("bom.segments.fill")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.number} aria-label={`${segmentNo(s.number)} ${placeText(s)}`}>
            <td className={cn(ptd, "font-mono font-semibold")}>{segmentNo(s.number)}</td>
            <td className={ptd}>{placeText(s)}</td>
            <td className={cn(ptd, right)}>{metres(Number(tenths(s.lengthMm)))}</td>
            <td className={ptd}>{cablesText(plan, s)}</td>
            <td className={ptd}>
              {s.conduit === null ? t("bom.segment.noConduit") : conduitText(s.conduit)}
            </td>
            <td className={cn(ptd, right)}>
              {s.conduit === null
                ? ""
                : t("bom.print.fillOfLimit", { fill: fillText(s.conduit), limit: s.conduit.limitPercent })}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function cutRows(bom: Bom, plan: Plan, rows: Bom["cable"]["pieces"]): ReactNode {
  const label = circuitLabels(plan);
  return (
    <table className="w-full border-collapse text-[8.5pt]">
      <thead>
        <tr>
          <th className={pth}>{t("bom.print.circuit")}</th>
          <th className={pth}>{t("bom.cable.type")}</th>
          <th className={pth}>{t("bom.pieces.ends")}</th>
          <th className={cn(pth, "text-right")}>{t("bom.print.piece")}</th>
          <th className={pth}>{t("bom.pieces.segments")}</th>
          <th className={pth} />
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const type = plan.catalog.cableTypes.find((c) => c.id === p.typeId);
          const single = type?.kind === "single-core";
          return (
            <tr key={p.cableId}>
              <td className={cn(ptd, "font-semibold")}>
                {label.get(p.circuitId) ?? t("bom.print.unknownCircuit")}
              </td>
              <td className={cn(ptd, "whitespace-nowrap")}>
                {single
                  ? t("bom.print.singleCores", { type: type?.name ?? p.typeId, count: p.conductors.length })
                  : (type?.name ?? p.typeId)}
              </td>
              <td className={ptd}>
                {t("bom.ends", { from: endName(plan, p.from), to: endName(plan, p.to) })}
              </td>
              <td className={cn(ptd, right, "font-semibold")}>{metres(Number(tenths(p.lengthMm)))}</td>
              <td className={cn(ptd, "font-mono text-[7.5pt] text-neutral-500")}>
                {(bom.segments.ofCable.get(p.cableId) ?? []).map(segmentNo).join(" ")}
              </td>
              {tick}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** All the sheets, in print order. */
function buildSheets(plan: Plan, bom: Bom, date: string, opt: Options): Sheet[] {
  const sheets: Sheet[] = [
    { title: t("bom.print.shopping"), body: shopping(plan, bom, date) },
    { title: t("bom.print.parts"), body: parts(bom) },
  ];
  if (opt.joints) sheets.push({ title: t("bom.print.joints"), body: jointsPerBox(bom, plan) });
  const segs = chunks(bom.segments.segments, SEGMENT_ROWS);
  segs.forEach((rows, i) =>
    sheets.push({
      title:
        segs.length === 1
          ? t("bom.print.segments")
          : t("bom.print.continued", { title: t("bom.print.segments"), page: i + 1, pages: segs.length }),
      body: (
        <>
          {i === 0 && <p className="mb-2 text-[8.5pt] text-neutral-500">{t("bom.print.segmentsNote")}</p>}
          {segmentRows(bom, plan, rows)}
        </>
      ),
    }),
  );
  if (opt.plan) {
    const levels = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
    for (const level of levels)
      for (const layer of ["attic", "rooms"] as const satisfies readonly PlanLayer[]) {
        if (!bom.segments.segments.some((s) => s.levelId === level.id && inLayer(s, layer))) continue;
        sheets.push({
          title: t(layer === "attic" ? "bom.print.planAttic" : "bom.print.planRooms", { level: level.name }),
          body: (
            <>
              <p className="mb-3 text-[8.5pt] text-neutral-500">{t("bom.print.planNote")}</p>
              <div className="h-[215mm] w-full">
                <PrintPlan plan={plan} levelId={level.id} layer={layer} segments={bom.segments.segments} />
              </div>
            </>
          ),
        });
      }
  }
  if (opt.cut) {
    const s = plan.bomSettings;
    const pieces = chunks(bom.cable.pieces, CUT_ROWS);
    pieces.forEach((rows, i) =>
      sheets.push({
        title:
          pieces.length === 1
            ? t("bom.print.cut")
            : t("bom.print.continued", { title: t("bom.print.cut"), page: i + 1, pages: pieces.length }),
        body: (
          <>
            {i === 0 && (
              <p className="mb-2 text-[8.5pt] text-neutral-500">
                {t("bom.print.cutNote", {
                  box: metres(s.boxSlackMm / 1000),
                  board: metres(s.boardSlackMm / 1000),
                  waste: s.cableWastePercent,
                })}
              </p>
            )}
            {cutRows(bom, plan, rows)}
          </>
        ),
      }),
    );
  }
  return sheets;
}

interface Options {
  readonly plan: boolean;
  readonly cut: boolean;
  readonly joints: boolean;
}

/**
 * The A4 preview over the app. Print hands the same sheets to the browser; the print stylesheet
 * shows only `#bom-print`, one sheet per page.
 */
export function PrintPreview({ plan, bom, onClose }: { plan: Plan; bom: Bom; onClose: () => void }) {
  const [opt, setOpt] = useState<Options>({ plan: true, cut: true, joints: false });
  const date = new Date().toLocaleDateString(t("date.locale"), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const footer = t("bom.print.footer", { project: plan.name, date });
  const sheets = buildSheets(plan, bom, date, opt);
  const toggles = [
    ["plan", t("bom.print.plan")],
    ["cut", t("bom.print.cutList")],
    ["joints", t("bom.print.jointsPerBox")],
  ] as const;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        id="bom-print"
        aria-label={t("bom.print.title")}
        showCloseButton={false}
        className="inset-0 top-0 left-0 z-[100] block h-full w-full max-w-none translate-x-0 translate-y-0 gap-0 overflow-auto rounded-none bg-neutral-200 p-0 text-base ring-0 sm:max-w-none data-open:zoom-in-100 data-closed:zoom-out-100 dark:bg-neutral-800"
      >
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-4 border-b bg-background px-4 py-2 text-[13px] text-foreground shadow-sm">
          <span className="font-semibold">{t("bom.print.title")}</span>
          <span className="text-muted-foreground">{t("bom.print.sheets", { count: sheets.length })}</span>
          <span className="flex-1" />
          <div role="group" aria-label={t("bom.print.options")} className="flex flex-wrap items-center gap-4">
            {toggles.map(([key, text]) => (
              <label key={key} className="flex items-center gap-2">
                <Checkbox
                  checked={opt[key]}
                  onCheckedChange={(c) => setOpt((o) => ({ ...o, [key]: c === true }))}
                  aria-label={text}
                />
                {text}
              </label>
            ))}
          </div>
          <Button variant="ghost" onClick={onClose}>
            {t("bom.print.close")}
          </Button>
          <Button className="gap-1.5" onClick={() => window.print()}>
            <HugeiconsIcon icon={PrinterIcon} strokeWidth={2} />
            {t("bom.print.go")}
          </Button>
        </div>
        {sheets.map((s, i) => (
          <section
            key={`${s.title}|${i}`}
            aria-label={s.title}
            className="sheet mx-auto my-6 flex h-[297mm] w-[210mm] flex-col overflow-hidden bg-white p-[14mm] text-[10.5pt] leading-snug text-neutral-900 shadow-md"
          >
            <div className="min-h-0 flex-1">
              {i > 0 && <h2 className="mb-2 text-[11pt] font-semibold">{s.title}</h2>}
              {s.body}
            </div>
            <footer className="mt-4 flex justify-between border-t border-neutral-300 pt-2 text-[8pt] text-neutral-500">
              <span>{footer}</span>
              <span>{t("bom.print.page", { page: i + 1, pages: sheets.length })}</span>
            </footer>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
