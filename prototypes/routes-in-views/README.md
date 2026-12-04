# Prototype: Routes in the views (#162)

Throwaway prototype, branch `prototype/circuit-list-shadcn`. It is never merged. The decisions are recorded in the resolution comment and two addenda on [#162](https://github.com/hawle/Wirepath/issues/162), and the map is [#154](https://github.com/hawle/Wirepath/issues/154). This folder holds the stills from each round.

## Run it

```sh
cd packages/app && npx vite          # then open
http://localhost:5173/?house=sample             # sample house, in memory
http://localhost:5173/?house=sample&many=1      # pads the legend to ~21 Circuits (two-floor house)
```

The routes come from a **fake router** (`packages/app/src/prototypeWiring/routes.ts`). Its routes look like the Milestone 4 result, with shared attic runs, Drops, Drill points and one Crossing, but none of the router rules are applied. The Trunk, Avoid and Keep-out areas are fake rectangles. Lengths are only illustrative.

## Where the code is

| File | What |
|---|---|
| `prototypeWiring/RoutesPlan.tsx` | The final layout: bottom drawer (vaul), Inspector drawer, Plan \| Both \| 3D, top-bar summary, the Routes layer in 2D, Isolate (room / supply path) |
| `prototypeWiring/Routes3D.tsx` | Routes, Drill points, Crossings, attic areas and Room junction boxes in 3D; 3D picking; the Isolate fade in 3D |
| `prototypeWiring/routes.ts` | The fake router, plus the Circuit colours |
| `prototypeWiring/routesStore.ts` | UI state, `litCables`, `pickedThing`, `supplyPath` |
| `prototypeWiring/RoutePanels.tsx` | Rounds 1–2 variants A / B / C (rejected, kept for reference) |
| `view3d/controls.tsx`, `view3d/camera.ts` | The ISO ▾ split button (SW / SE / NE / NW) |
| `components/ui/drawer-radix.tsx` | shadcn's Radix Drawer (`vaul`), added for the bottom drawer |

## Accepted layout, in short

- Main tabs are **Plan | Circuits | Circuit diagram**; there is no 3D tab. **Plan | Both | 3D** and the **Route summary** sit in the top bar.
- **Routes is a layer** on the Plan's own 2D editor and in the 3D pane. Each cable is drawn in its Circuit's colour, and cables that share a run sit side by side.
- **One bottom drawer.** Closed, it peeks with Routes, Roof, Isolate, Show Levels up to, and "Circuits ●●● N of M shown". Open, it is the legend in three columns.
- **The Inspector is a right drawer.** It opens when you select something, click a route, or arm a drawing tool.
- **Clicking a run**, a Drill point, a Crossing or a Room junction box lists the cables there.
- **Isolate** works on a room, or on a device's **Supply path** (the board → boxes → device, plus its switch cables).
- **3D camera:** ISO ▾ (SW / SE / NE / NW) / Top / Front, shown with 2D on or off.

## Stills, by round

| Round | Files | What it showed |
|---|---|---|
| 1 | `A*.png`, `B*.png`, `C.png` | Three variants: legend, bundles, attic plan beside 3D |
| 2 | `C2-*.png` | Variant C with the legend on top and a resizable split |
| 3 | `R3-*.png` | One plan: routes on the Plan tab, 3D pane beside it |
| 4–6 | `R4-*`, `R5-*`, `R6-*` | Drawers: legend from top, then bottom; strip at the bottom |
| 7 | `R7-*` | One vaul drawer that peeks; summary moved to the top bar |
| 8 | `R8-*` | Roof / Isolate / Levels in the drawer; Isolate a room |
| 9 | `R9-*` | ISO ▾ with SW / SE / NE / NW |
| 10–11 | `R10-*`, `R11-*` | 3D-only camera row; Inspector opens on a drawing tool |
| after | `R12-*`, `R13-*` | Junction boxes in 3D; Isolate a supply path |
