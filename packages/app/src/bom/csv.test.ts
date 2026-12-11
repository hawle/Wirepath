import { bom, Plan } from "@wirepath/engine";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { csvBytes, csvFiles, csvText, exportFile } from "./csv.ts";

/* The CSV export (#275): bom.csv alone or with the cut list, Segments and Joints; comma or semicolon. */

const plan = Plan.parse(JSON.parse(sampleM5));
const b = bom(plan);

describe("csvFiles", () => {
  it("one file is bom.csv with the shopping list header", () => {
    const files = csvFiles(b, plan, "one");
    expect(files.map((f) => f.name)).toEqual(["bom.csv"]);
    expect(files[0]!.rows[0]).toEqual(["Section", "Item", "Spec", "Qty", "Unit", "Note"]);
  });

  it("bom.csv lists every section's items to buy, cables by trade name first", () => {
    const rows = csvFiles(b, plan, "one")[0]!.rows.slice(1);
    const sections = [...new Set(rows.map((r) => r[0]))];
    expect(sections).toEqual([
      "Cable",
      "Conduit",
      "Boxes and devices",
      "Joints",
      "Protection",
      "Drill points",
    ]);
    const cable = rows.filter((r) => r[0] === "Cable");
    expect(cable.map((r) => r[1])).toEqual(b.cable.types.map((x) => x.name));
    expect(cable[0]![1]).toMatch(/^MBCu \(NYM-J\)/);
    expect(cable.map((r) => r[3])).toEqual(b.cable.types.map((x) => x.metres));
    // Wagos by size, with no article numbers (out of scope).
    expect(rows.filter((r) => r[0] === "Joints").map((r) => r[1])).toEqual(["Wago 5", "Wago 3", "Wago 2"]);
    const wagos = rows.filter((r) => r[0] === "Joints").reduce((n, r) => n + Number(r[3]), 0);
    expect(wagos).toBe(b.joints.totalWagos);
    const holes = rows.filter((r) => r[0] === "Drill points").reduce((n, r) => n + Number(r[3]), 0);
    expect(holes).toBe(b.drills.totalHoles);
    const parts = rows.filter((r) => r[0] === "Protection").reduce((n, r) => n + Number(r[3]), 0);
    expect(parts).toBe(b.protection.totalParts);
  });

  it("bom.csv lists frames by positions before the inserts, a group as one frame", () => {
    const [first, second] = plan.devices.filter((d) => d.type === "socket");
    const grouped: Plan = {
      ...plan,
      deviceGroups: [{ id: "device-group-1", arrangement: "horizontal", deviceIds: [first!.id, second!.id] }],
    };
    const frames = (p: Plan) =>
      csvFiles(bom(p), p, "one")[0]!
        .rows.filter((r) => r[0] === "Boxes and devices" && String(r[1]).startsWith("Frame"))
        .map((r) => [r[1], r[3]]);
    const before = Object.fromEntries(frames(plan));
    const after = Object.fromEntries(frames(grouped));
    expect(after["Frame, 2 positions"]).toBe(1);
    expect(after["Frame, 1 position"]).toBe(before["Frame, 1 position"]! - 2);
    const inserts = (p: Plan) =>
      csvFiles(bom(p), p, "one")[0]!
        .rows.filter((r) => String(r[1]).startsWith("Socket"))
        .map((r) => r[3]);
    expect(inserts(grouped)).toEqual(inserts(plan));
  });

  it("the zip shape adds pieces.csv, segments.csv and joints.csv", () => {
    const files = csvFiles(b, plan, "zip");
    expect(files.map((f) => f.name)).toEqual(["bom.csv", "pieces.csv", "segments.csv", "joints.csv"]);
    const pieces = files[1]!.rows;
    expect(pieces).toHaveLength(1 + b.cable.pieces.length + b.unrouted.length);
    expect(pieces[0]).toContain("Conductors");
    const segments = files[2]!.rows;
    expect(segments).toHaveLength(1 + b.segments.segments.length);
    expect(segments[1]![0]).toBe("#1");
    const joints = files[3]!.rows;
    const lines = b.joints.perBox.flatMap((box) => box.lines.flatMap((l) => l.joints));
    expect(joints).toHaveLength(1 + lines.length);
  });

  it("is the same twice, and from a copy of the plan", () => {
    const copy = structuredClone(plan);
    expect(csvFiles(b, plan, "zip")).toEqual(csvFiles(bom(copy), copy, "zip"));
  });
});

describe("csvText", () => {
  const file = {
    name: "x.csv",
    rows: [
      ["a", "b;c", 'say "hi"'],
      ["n", 1.5, 3],
    ],
  };
  it("comma: decimal point, quotes where needed, CRLF", () => {
    expect(csvText(file, "comma")).toBe('a,b;c,"say ""hi"""\r\nn,1.5,3\r\n');
  });
  it("semicolon: decimal comma for numbers only, text untouched", () => {
    expect(csvText(file, "semicolon")).toBe('a;"b;c";"say ""hi"""\r\nn;1,5;3\r\n');
    expect(csvText({ name: "x", rows: [["1.5 m", 1.5]] }, "semicolon")).toBe("1.5 m;1,5\r\n");
  });
  it("text a spreadsheet would run as a formula starts with an apostrophe, in both dialects", () => {
    const risky = { name: "x", rows: [["=SUM(A1)", "+1", "-x", "@cmd", "Kitchen", -2]] };
    expect(csvText(risky, "comma")).toBe("'=SUM(A1),'+1,'-x,'@cmd,Kitchen,-2\r\n");
    expect(csvText(risky, "semicolon")).toBe("'=SUM(A1);'+1;'-x;'@cmd;Kitchen;-2\r\n");
  });
});

describe("exportFile", () => {
  const head = (bytes: Uint8Array) => [...bytes.slice(0, 3)];
  it("one file: bom.csv, UTF-8 with a byte order mark", () => {
    const out = exportFile(csvFiles(b, plan, "one"), "semicolon", "My: house");
    expect(out.name).toBe("bom.csv");
    expect(out.type).toBe("text/csv;charset=utf-8");
    expect(head(out.bytes)).toEqual([0xef, 0xbb, 0xbf]);
    expect(strFromU8(out.bytes.slice(3)).startsWith("Section;Item;Spec;Qty;Unit;Note\r\n")).toBe(true);
  });
  it("zip: each file has the byte order mark and the chosen separator; same bytes twice", () => {
    const files = csvFiles(b, plan, "zip");
    const out = exportFile(files, "comma", "House");
    expect(out.name).toBe("House – BOM.zip");
    const entries = unzipSync(out.bytes);
    expect(Object.keys(entries)).toEqual(["bom.csv", "pieces.csv", "segments.csv", "joints.csv"]);
    for (const e of Object.values(entries)) expect(head(e)).toEqual([0xef, 0xbb, 0xbf]);
    expect(strFromU8(entries["bom.csv"]!.slice(3))).toBe(csvText(files[0]!, "comma"));
    expect([...exportFile(csvFiles(b, plan, "zip"), "comma", "House").bytes]).toEqual([...out.bytes]);
    expect([...csvBytes(files[0]!, "comma")]).toEqual([...entries["bom.csv"]!]);
  });
});
