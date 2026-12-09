// PROTOTYPE (throwaway, branch prototype/bom-view, ticket #234): the CSV export. Two shapes to
// compare: one file (bom.csv, everything to buy) or a zip with the shopping list plus the cut list
// (pieces.csv), segments.csv and joints.csv. Two dialects: comma + decimal point, or semicolon +
// decimal comma (what Excel expects on a Hungarian system).
import { strToU8, zipSync } from "fflate";
import { KIND_LABEL, type Bom } from "./model.ts";

export type CsvShape = "one" | "zip";
export type CsvDialect = "comma" | "semicolon";

export interface CsvFile {
  name: string;
  rows: (string | number)[][];
}

const n1 = (m: number) => Math.round(m * 10) / 10;

export function csvFiles(bom: Bom, projectName: string, shape: CsvShape): CsvFile[] {
  const buy: (string | number)[][] = [["Section", "Item", "Spec", "Qty", "Unit", "Note"]];
  for (const c of bom.cables) buy.push(["Cable", c.type.name, `${c.pieces.length} ${c.pieces.length === 1 ? "piece" : "pieces"}`, c.metres, "m", c.buy]);
  for (const w of bom.wires) buy.push(["Cable", `MCu (H07V-U) ${w.mm2} ${w.colour}`, `${w.pieces} ${w.pieces === 1 ? "piece" : "pieces"}`, w.metres, "m", w.buy]);
  for (const c of bom.conduits)
    buy.push(["Conduit", `Conduit Ø ${c.nominal}`, `${c.grade}, ${c.segments} Segments`, c.metres, "m", `${c.sticks} ${c.sticks === 1 ? "stick" : "sticks"} of 3 m`]);
  for (const g of bom.parts)
    for (const r of g.rows) buy.push([g.title, r.item, r.spec ?? "", r.qty, r.unit ?? "pcs", r.note ?? ""]);
  for (const d of bom.drills) buy.push(["Drill points", d.item, d.spec ?? "", d.qty, "holes", ""]);
  const files: CsvFile[] = [{ name: "bom.csv", rows: buy }];
  if (shape === "one") return files;

  const pieces: (string | number)[][] = [
    ["Circuit", "Cable type", "From", "To", "Routed m", "Slack m", "Waste m", "Piece m", "Cores", "Segments"],
  ];
  for (const p of bom.pieces)
    pieces.push([
      p.circuitLabel,
      p.typeName,
      p.from,
      p.to,
      n1(p.routedM),
      n1(p.slackM),
      n1(p.wasteM),
      p.pieceM,
      p.cores.map((c) => `${c.role} ${c.colour}`).join(" / "),
      p.segments.join(" "),
    ]);
  for (const r of bom.noRoute) pieces.push([r.circuitLabel, "", r.from, r.to, "", "", "", "", "", "no route, not counted"]);

  const segs: (string | number)[][] = [
    ["Segment", "Place", "Kind", "Length m", "Cables", "Conduit", "Grade", "Cable area mm2", "Conduit area mm2", "Fill %", "Limit %"],
  ];
  for (const s of bom.segments)
    segs.push([
      s.no,
      s.place,
      KIND_LABEL[s.kind],
      n1(s.lengthM),
      s.cableList,
      `${s.conduit.count > 1 ? `${s.conduit.count} x ` : ""}Ø ${s.conduit.nominal}`,
      s.conduit.grade,
      Math.round(s.conduit.areaMm2),
      Math.round(s.conduit.conduitAreaMm2),
      Math.round(s.conduit.fillPct),
      s.conduit.limitPct,
    ]);

  const joints: (string | number)[][] = [["Box", "Box kind", "Circuit", "Role", "Conductors", "Connector"]];
  for (const j of bom.joints) joints.push([j.locName, j.locKind, j.circuitLabel, j.role, j.conductors, j.connector]);

  void projectName;
  return [...files, { name: "pieces.csv", rows: pieces }, { name: "segments.csv", rows: segs }, { name: "joints.csv", rows: joints }];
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
