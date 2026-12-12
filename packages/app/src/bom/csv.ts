import type { Bom, Joint, Plan } from "@wirepath/engine";
import { strToU8, zipSync } from "fflate";
import { meterName } from "../circuits/protection.ts";
import { t } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { colourText, roleText } from "../ui/conductorText.ts";
import { deviceName, frameName } from "./DevicesSection.tsx";
import { amountText, boxName, roleName, WAGO_SIZES, wagoName } from "./JointsSection.tsx";
import { labels, partName } from "./ProtectionSection.tsx";
import { buyHint, circuitLabels, drillText, sticksText, tenths } from "./format.ts";
import { cablesText, conduitText, gradeText, kindText, placeText, segmentNo } from "./segmentText.ts";

/*
 * The BOM's CSV export (PRD #256 stories 31, 32; #234 grilling), from the engine's `bom(plan)`.
 * Two shapes: one file (bom.csv, everything to buy) or a zip with the shopping list plus the cut
 * list (pieces.csv), segments.csv and joints.csv. Two dialects: comma + decimal point, or
 * semicolon + decimal comma (what Excel expects on a Hungarian system). Every file is UTF-8 with a
 * byte order mark. All builders are pure: the same Plan gives the same files and the same bytes.
 * Sections are visited in `BOM_SECTIONS` order (Cable, Conduit, Boxes and devices, Joints,
 * Protection, Drill points), so Print can follow the same order.
 */

export type CsvShape = "one" | "zip";
export type CsvDialect = "comma" | "semicolon";
export type CsvCell = string | number;

export interface CsvFile {
  readonly name: string;
  readonly rows: readonly (readonly CsvCell[])[];
}

/** A piece length or part of it in metres to 0.1, as a number (a decimal comma is a dialect's job). */
const m1 = (mm: number) => Number(tenths(mm));

const count = (n: number) => (n === 1 ? t("bom.csv.piece") : t("bom.csv.pieces", { count: n }));

/** bom.csv: one row per thing to buy. */
function shoppingList(bom: Bom, plan: Plan): CsvCell[][] {
  const rows: CsvCell[][] = [
    [
      t("bom.csv.section"),
      t("bom.csv.item"),
      t("bom.csv.spec"),
      t("bom.csv.qty"),
      t("bom.csv.unit"),
      t("bom.csv.note"),
    ],
  ];
  const m = t("bom.csv.m");
  const pcs = t("bom.csv.pcs");

  const cable = t("bom.cable");
  for (const c of bom.cable.types)
    rows.push([cable, c.name, count(c.pieces.length), c.metres, m, buyHint(c)]);

  const conduit = t("bom.conduit");
  for (const c of bom.conduit.types) {
    const item = `${t("bom.conduit.size", { nominal: c.nominalMm })} ${gradeText(c.duty)}`;
    const sticks = sticksText(c);
    rows.push([conduit, item, t("bom.csv.segmentCount", { count: c.segments }), c.metres, m, sticks]);
  }

  const devices = t("bom.devices");
  for (const b of bom.devices.boxes)
    rows.push([devices, t(`bom.box.${b.kind}`), t(`bom.devices.boxNote.${b.kind}`), b.count, pcs, ""]);
  for (const f of bom.devices.frames)
    rows.push([devices, frameName(f), t("bom.devices.frameNote"), f.count, pcs, ""]);
  for (const d of bom.devices.devices)
    rows.push([devices, deviceName(d), t(`bom.devices.note.${d.kind}`), d.count, pcs, ""]);

  const joints = t("bom.joints");
  for (const size of WAGO_SIZES)
    if (bom.joints.wagos[size] > 0)
      rows.push([
        joints,
        wagoName(size),
        t("bom.joints.slots", { n: size }),
        bom.joints.wagos[size],
        pcs,
        "",
      ]);

  const protection = t("bom.protection");
  for (const meter of bom.protection.meters)
    for (const part of meter.parts)
      rows.push([
        protection,
        partName(part),
        t("bom.protection.meter", { meter: meterName(meter.meterId) }),
        part.count,
        pcs,
        part.circuitIds.length === 0
          ? ""
          : t("bom.protection.for", { circuits: labels(plan, part.circuitIds) }),
      ]);

  const drills = t("bom.drills");
  for (const r of bom.drills.rows)
    rows.push([drills, t(`bom.drills.kind.${r.kind}`), drillText(r), r.holes, t("bom.csv.holes"), ""]);
  return rows;
}

/** pieces.csv: the cut list, one row per cable in BOM order, then the cables with no route. */
function cutList(bom: Bom, plan: Plan): CsvCell[][] {
  const label = circuitLabels(plan);
  const typeName = new Map(plan.catalog.cableTypes.map((c) => [c.id, c.name]));
  const rows: CsvCell[][] = [
    [
      t("bom.csv.circuit"),
      t("bom.csv.cableType"),
      t("bom.csv.from"),
      t("bom.csv.to"),
      t("bom.csv.routedM"),
      t("bom.csv.slackM"),
      t("bom.csv.wasteM"),
      t("bom.csv.pieceM"),
      t("bom.csv.conductors"),
      t("bom.csv.segments"),
    ],
  ];
  for (const p of bom.cable.pieces)
    rows.push([
      label.get(p.circuitId) ?? "",
      typeName.get(p.typeId) ?? p.typeId,
      endName(plan, p.from),
      endName(plan, p.to),
      m1(p.routedMm),
      m1(p.slackMm),
      m1(p.wasteMm),
      m1(p.lengthMm),
      p.conductors.map((c) => `${roleText(c)} ${colourText(c)}`).join(" / "),
      (bom.segments.ofCable.get(p.cableId) ?? []).map(segmentNo).join(" "),
    ]);
  for (const r of bom.unrouted)
    rows.push([
      label.get(r.circuitId) ?? "",
      "",
      endName(plan, r.from),
      endName(plan, r.to),
      "",
      "",
      "",
      "",
      "",
      t("bom.csv.noRoute"),
    ]);
  return rows;
}

/** segments.csv: one row per Segment in number order, with its Conduit calculation. */
function segmentList(bom: Bom, plan: Plan): CsvCell[][] {
  const rows: CsvCell[][] = [
    [
      t("bom.csv.segment"),
      t("bom.csv.place"),
      t("bom.csv.kind"),
      t("bom.csv.lengthM"),
      t("bom.csv.cables"),
      t("bom.csv.conduit"),
      t("bom.csv.cableAreaMm2"),
      t("bom.csv.conduitAreaMm2"),
      t("bom.csv.fill"),
      t("bom.csv.limit"),
    ],
  ];
  for (const s of bom.segments.segments) {
    const fit = s.conduit;
    rows.push([
      segmentNo(s.number),
      placeText(s),
      kindText(s),
      m1(s.lengthMm),
      cablesText(plan, s),
      fit === null ? t("bom.csv.noConduit") : conduitText(fit),
      fit === null ? "" : Math.round(fit.areaMm2),
      fit === null ? "" : Math.round(fit.conduitAreaMm2),
      fit === null ? "" : Math.round(fit.fillPercent),
      fit === null ? "" : fit.limitPercent,
    ]);
  }
  return rows;
}

/** "Wago 5 + Wago 5, jumper"; "device terminal" when the conductor goes straight onto the device. */
function connector(j: Joint): string {
  return j.wagos.length === 0 ? t("bom.csv.terminals") : amountText(j).replace(/^\d+ → /, "");
}

/** joints.csv: one row per Wago Joint, box by box (board outwards), each box's Circuits in board order. */
function jointList(bom: Bom, plan: Plan): CsvCell[][] {
  const label = circuitLabels(plan);
  const rows: CsvCell[][] = [
    [
      t("bom.csv.box"),
      t("bom.csv.boxKind"),
      t("bom.csv.circuit"),
      t("bom.csv.role"),
      t("bom.csv.conductors"),
      t("bom.csv.connector"),
    ],
  ];
  for (const box of bom.joints.perBox)
    for (const line of box.lines)
      for (const j of line.joints)
        rows.push([
          boxName(plan, box),
          t(`bom.box.${box.kind}`),
          label.get(line.circuitId) ?? "",
          roleName(j),
          j.conductors,
          connector(j),
        ]);
  return rows;
}

/** The files of an export: bom.csv, and with the zip shape the cut list, Segments and Joints. */
export function csvFiles(bom: Bom, plan: Plan, shape: CsvShape): CsvFile[] {
  const files: CsvFile[] = [{ name: "bom.csv", rows: shoppingList(bom, plan) }];
  if (shape === "one") return files;
  return [
    ...files,
    { name: "pieces.csv", rows: cutList(bom, plan) },
    { name: "segments.csv", rows: segmentList(bom, plan) },
    { name: "joints.csv", rows: jointList(bom, plan) },
  ];
}

/** Text a spreadsheet would run as a formula: it starts with = + - or @. */
const FORMULA_START = /^[=+\-@]/;

/**
 * A file as text: CRLF rows; numbers get a decimal comma in the semicolon dialect. Text is
 * untouched, except that text starting like a formula gets an apostrophe so it stays text.
 */
export function csvText(file: CsvFile, dialect: CsvDialect): string {
  const sep = dialect === "comma" ? "," : ";";
  const cell = (v: CsvCell) => {
    let s = String(v);
    if (typeof v === "number" && dialect === "semicolon") s = s.replace(".", ",");
    if (typeof v === "string" && FORMULA_START.test(s)) s = `'${s}`;
    return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return file.rows.map((r) => r.map(cell).join(sep)).join("\r\n") + "\r\n";
}

const BYTE_ORDER_MARK = "﻿";

/** UTF-8 with a byte order mark, so Excel reads the accents. */
export const csvBytes = (file: CsvFile, dialect: CsvDialect): Uint8Array =>
  strToU8(BYTE_ORDER_MARK + csvText(file, dialect));

export interface CsvDownload {
  readonly name: string;
  readonly type: string;
  readonly bytes: Uint8Array;
}

/**
 * What to download: the one file as bom.csv (spec), or the zip of all of them named after the
 * project ("House – BOM.zip"). Same Plan, same bytes.
 */
export function exportFile(files: readonly CsvFile[], dialect: CsvDialect, projectName: string): CsvDownload {
  if (files.length === 1)
    return { name: files[0]!.name, type: "text/csv;charset=utf-8", bytes: csvBytes(files[0]!, dialect) };
  const base = projectName.replace(/[^\w\- ]+/g, "").trim() || "project";
  const name = t("bom.csv.fileName", { name: base });
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = csvBytes(f, dialect);
  // A fixed time stamp, so the zip is byte for byte the same on every export.
  return {
    name: `${name}.zip`,
    type: "application/zip",
    bytes: zipSync(entries, { mtime: Date.UTC(2000, 0, 1) }),
  };
}

/** Hand the file to the browser. */
export function downloadCsv(download: CsvDownload): void {
  const blob = new Blob([download.bytes as BlobPart], { type: download.type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = download.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
