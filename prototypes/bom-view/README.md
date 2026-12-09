# Prototype: BOM view and export (#234)

Throwaway prototype on branch `prototype/bom-view` (built on `prototype/circuits-protection`, so the merged Circuits page from #233 is there, fixed to its layout C). It is never merged. The map is [#226](https://github.com/hawle/Wirepath/issues/226).

## Run it

```sh
cd packages/app && npx vite
http://localhost:5173/?house=sample&tab=bom&bom=A    # bom=A|B|C, joints=total|box|circuit
```

Alt+← / Alt+→, or the pill at the bottom, switches the layout. The sample house has one cable with no route (L5, Main board → Garage box), so the "not counted" banner shows. One switch cable (L2, Living box → Switch · Living) is switched to MCu single cores, so the per-colour rows show.

## The three layouts

| Key | Name | Where the BOM lives | How a Segment leads back to the plan |
|---|---|---|---|
| A | BOM tab · one page | A third main tab: Plan \| Circuits \| BOM. One page that reads like the printout, with a contents rail: Cable, Conduit, Boxes and devices, Joints, Protection, Drill points, Segments. | Click a Segment row: it opens with the fill calculation and its cables. **Show on plan (2D + 3D)** goes to the Plan tab, picks the run (its cables lit, the others faded, in 2D and 3D), draws the Segment yellow with its number, and shows a **Back to BOM** pill. |
| B | BOM tab · plan + lists | The BOM tab, split: a plan sketch of the Level with the Segment numbers on the left (**Attic runs \| Runs in rooms**), and on the right the totals, the banner and tabs **Segments · Shopping list · Cable pieces · Joints**. | The sketch and the list pick each other: click a run on the sketch to find its row, click a row to light it on the sketch. Hovering a cable piece lights all its Segments. **Show on plan** goes to the real plan, as in A. |
| C | BOM panel over the Plan | No BOM tab. A **BOM · 311 m** button in the top bar opens a wide right panel over the plan, with folding sections. | Hover a Segment row: its run lights on the real 2D plan. Click it: the run is picked on the real plan in 2D and 3D, and you stay in the panel. |

## The same in every layout

- **Totals:** Cable, Conduit, Boxes, Wagos, Drill points, Segments.
- **No route:** "1 cable has no route and is not counted", with the cable and **Show on plan**. Totals, conduit and Segments leave it out (#230).
- **Cable:** one row per type (`MBCu (NYM-J) 3×1.5 · 18 pieces · 106 m · 1 × 100 m ring + 6 m cut`). Click a type for its pieces: Circuit, from → to, **conductors with their colours** (L brown, N blue, PE green-yellow, Ls black, Spare grey; L1/L2/L3 on a 5×2.5), route + slack + waste, the piece length, and the Segments it runs through. MCu single cores show metres per colour.
- **Conduit:** metres per diameter first, the grade as a quiet label (`Ø 16 MÜ II · 57 m · 19 sticks of 3 m · 42 Segments`).
- **Parts:** boxes (one device box per gang, connection boxes, Room junction boxes), sockets and switches, light outlets, Wagos, and the protection per Meter (main switch, SPD, RCDs, MCBs, RCBOs) from the Circuits page.
- **Joints:** a switch with **Totals | Per box | Per Circuit**. Per box lists each box with one line per Circuit (`L2: N 4 → Wago 5 · PE 4 → Wago 5 · L 4 → Wago 5 · Ls 3 → Wago 3`).
- **Drill points:** per kind with the drill size (`Ceiling · Ø 26 drill × 13`).
- **Segments:** No., place, length, cables (`4 × 3×2.5 + 2 × 3×1.5`), conduit, fill. An open row shows the calculation (`409 mm² in MÜ I 50 (inner Ø 44.3, 1541 mm²) = 27 %, limit 40 % for 3 or more`).
- **Export CSV** dialog: **One file** (`bom.csv`, everything to buy) or **Zip with 4 files** (`bom.csv`, the cut list `pieces.csv`, `segments.csv`, `joints.csv`), and **Comma + decimal point** or **Semicolon + decimal comma** (what Excel opens directly on a Hungarian system). A preview shows the first rows of each file. Download works.
- **Print** opens an A4 preview, and Print prints it: page 1 the shopping list (cable, conduit, Drill points, with ☐ to tick), page 2 the parts, then the Segments table, then a plan per Level with every Segment number (attic runs, then runs in rooms), then the cut list. Checkboxes turn the plan, the cut list and Joints per box on or off.

## What the prototype showed

- **Segment numbers clash with Circuit codes.** Socket Circuits are already S1, S2, … (lights L1, appliances D1). In the cut list a piece reads "S3 · Bedroom 1 box → Socket" next to "Segments S1 S10 S11". The numbering from #230 needs another prefix.
- **94 Segments for the sample house**, many under 0.5 m (every place a cable joins or leaves starts a new one). The Segment table is 3 print pages, and "Attic above Living" is the place name of 15 of them, so the list alone does not tell you where a Segment is. The sketch (B, and the print plan) or the real plan (C) does.
- **Two Room junction boxes in one room** (1.5 and 2.5 mm²) need the cross-section in their name ("Living box (1.5 mm²)").

## Where the code is

| File | What |
|---|---|
| `packages/app/src/prototypeBom/model.ts` | Fake BOM: cable types by kind, pieces with slack and waste, Segments from the saved route paths, conduit by fill, parts, Joints, protection, Drill points |
| `packages/app/src/prototypeBom/csv.ts` | The CSV files and the zip |
| `packages/app/src/prototypeBom/ui.tsx` | Shared pieces: pill, tables, Joints switch, CSV dialog, print preview, plan sketch, the yellow Segment highlight on the 2D plan |
| `packages/app/src/prototypeBom/variants.tsx` | Layouts A, B, C and the top-bar BOM button |

## Limits of the fake

- Cable types are guessed: switch cables 5×1.5, everything else the placeholder's size. No overflow, no 7-core.
- Segments are worked out in the app from the saved route paths; the real ones come from the engine. Numbering is "attic first, then nearest the board", not Feeder / Hub link order.
- Joints count one conductor per cable end (plus the device's own tail where a chain passes through). Deep boxes count devices where 3 or more cables meet (none in the sample).
- Adjacent Segments with the same conduit size are not merged into one conduit piece.
- Exterior vs partition wall for Drill points is a guess (a one-face Wall is exterior).
- Settings (slack, waste, fill limits) are fixed; Project settings → BOM is not built.

## Stills

| File | Shows |
|---|---|
| `a1.png`, `a3.png`, `a4.png`, `joints.png` | A: the page; a Segment row open; Show on plan (S1 in yellow, Back to BOM); Joints per box |
| `b1.png`, `b2.png`, `bdark.png` | B: attic runs with S7 picked; runs in rooms with the Cable pieces tab; dark |
| `c1.png` | C: the panel over the plan, S11 lit on the real plan |
| `p1.png`, `p3.png`, `csv.png` | Print preview page 1; the Segments table ending and the attic plan with numbers; the CSV dialog |
