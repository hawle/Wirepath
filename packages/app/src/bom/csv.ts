// The CSV export, lifted from the BOM prototype (#234) for #275, which wires it to an Export CSV
// dialog. Not used yet. Two shapes: one file (bom.csv, everything to buy) or a zip with the
// shopping list plus the cut list (pieces.csv), segments.csv and joints.csv. Two dialects: comma +
// decimal point, or semicolon + decimal comma (what Excel expects on a Hungarian system).
// So far it holds the Cable rows and the cut list; each BOM section adds its rows as it lands
// (Conduit, parts, Drill points to bom.csv; segments.csv with #265, joints.csv with #264).
import type { Bom, Plan } from "@wirepath/engine";
import { strToU8, zipSync } from "fflate";
import { endName } from "../routing/routePick.ts";
import { buyHint, tenths } from "./format.ts";

export type CsvShape = "one" | "zip";
export type CsvDialect = "comma" | "semicolon";

export interface CsvFile {
  name: string;
  rows: (string | number)[][];
}

const m1 = (mm: number) => Number(tenths(mm));

export function csvFiles(bom: Bom, plan: Plan, shape: CsvShape): CsvFile[] {
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  const buy: (string | number)[][] = [["Section", "Item", "Spec", "Qty", "Unit", "Note"]];
  for (const c of bom.cable.types)
    buy.push([
      "Cable",
      c.name,
      `${c.pieces.length} ${c.pieces.length === 1 ? "piece" : "pieces"}`,
      c.metres,
      "m",
      buyHint(c),
    ]);
  const files: CsvFile[] = [{ name: "bom.csv", rows: buy }];
  if (shape === "one") return files;

  // A Single cores type is several rows (one per colour); a piece names the catalog type.
  const typeName = new Map(plan.catalog.cableTypes.map((c) => [c.id, c.name]));
  const pieces: (string | number)[][] = [
    ["Circuit", "Cable type", "From", "To", "Routed m", "Slack m", "Waste m", "Piece m"],
  ];
  for (const p of bom.cable.pieces)
    pieces.push([
      label.get(p.circuitId) ?? "",
      typeName.get(p.typeId) ?? p.typeId,
      endName(plan, p.from),
      endName(plan, p.to),
      m1(p.routedMm),
      m1(p.slackMm),
      m1(p.wasteMm),
      m1(p.lengthMm),
    ]);
  for (const r of bom.unrouted)
    pieces.push([
      label.get(r.circuitId) ?? "",
      "",
      endName(plan, r.from),
      endName(plan, r.to),
      "",
      "",
      "",
      "no route, not counted",
    ]);
  return [...files, { name: "pieces.csv", rows: pieces }];
}

export function csvText(file: CsvFile, dialect: CsvDialect): string {
  const sep = dialect === "comma" ? "," : ";";
  const cell = (v: string | number) => {
    let s = typeof v === "number" ? String(v) : v;
    if (typeof v === "number" && dialect === "semicolon") s = s.replace(".", ",");
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return file.rows.map((r) => r.map(cell).join(sep)).join("\r\n") + "\r\n";
}

export function downloadCsv(files: CsvFile[], dialect: CsvDialect, projectName: string) {
  const base = projectName.replace(/[^\w\- ]+/g, "").trim() || "project";
  const bomMark = "﻿";
  let blob: Blob;
  let name: string;
  if (files.length === 1) {
    blob = new Blob([bomMark + csvText(files[0]!, dialect)], { type: "text/csv;charset=utf-8" });
    name = `${base} – BOM.csv`;
  } else {
    const entries: Record<string, Uint8Array> = {};
    for (const f of files) entries[f.name] = strToU8(bomMark + csvText(f, dialect));
    blob = new Blob([zipSync(entries) as BlobPart], { type: "application/zip" });
    name = `${base} – BOM.zip`;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
