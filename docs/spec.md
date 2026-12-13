# Wirepath specification

This document describes Wirepath as it is built on `main` (release v0.5.1, December 2026), the features still to build for v1, and the roadmap after it. Where it gives a number, a default or a threshold, that value was checked against the code.

Terms in **bold** are defined in the glossary, [`CONTEXT.md`](../CONTEXT.md). Architectural decisions are in [`docs/adr/`](adr/). Research and reference notes the shipped code relies on are listed under [Sources](#sources).

## Contents

1. [What Wirepath is](#1-what-wirepath-is)
2. [Architecture and data](#2-architecture-and-data)
3. [Functionality as built](#3-functionality-as-built)
4. [Known limitations and gaps](#4-known-limitations-and-gaps)
5. [Roadmap](#5-roadmap)
6. [Release history](#6-release-history)

[Sources](#sources): the research and reference notes behind the numbers.

## 1. What Wirepath is

Wirepath turns a floor plan and a device layout into a complete house wiring plan: Circuits and their protection, real 3D cable routes through the attic, ceilings and walls, the cable type and every core of each cable, the Joints in every box, the rule checks, and a bill of materials. Other tools draw straight lines from a switch to a light. Wirepath routes each cable the way it is installed, and bundles cables into shared runs inside the attic regions the user prefers (**Trunk areas**).

### Who it is for

One homeowner with strong electrical knowledge who plans a whole house installation, from the main board to every end point, and then builds it or hands the plan to an electrician. The rules follow Hungarian practice (MSZ HD 60364) with DIN 18015-3 installation zones; the UI is in English.

### Design principles

- **Deterministic, no AI.** Every proposal, route, check and BOM line comes from pure functions: the same plan gives the same result, also from shuffled input. There is no AI inside the tool.
- **Browser only.** A static web app in TypeScript with no server and no account. It runs from `localhost` or any static https host.
- **The project is a folder.** A project is a folder (or a zip of it) with `plan.json` (the **Working state**), a `snapshots/` folder of **Snapshots**, and the floor plan images. Every file is plain JSON, diffable and fit for git ([ADR-0002](adr/0002-project-folder-snapshot-tree.md)).
- **Propose, never overrule.** The tool proposes Circuits, boxes, switch links, cable types, routes and protection. Whatever the user changes by hand is **Locked** and kept through every later proposal. A choice that breaks a rule is kept and raises a **Warning**; nothing is changed silently, and no Warning ever blocks an edit.
- **Every floor plan starts as bare walls.** Wirepath plans new installations; there is no existing cabling to import.

### In scope for v1

- Floor plan: trace **Wall faces** over a calibrated **Underlay** image, or draw from scratch; Walls paired from the faces; rooms with a **Room type**; **Room dividers**; doors and windows (**Openings**); several Levels; the attic with a gable or flat roof; one **Outdoor area** per Level.
- Devices from a generic catalog: main board, **Sockets**, switches, lights, appliances; **Device groups** for devices on one spot.
- Room-hub wiring ([ADR-0001](adr/0001-room-hub-wiring.md)): **Room junction boxes**, **Feeders**, **Hub links**, **Socket chains**, **Light chains**, **Switch cables**, **Direct connections**.
- Automatic circuit proposal, split by **Outlets** and assessed load; protection suggestion (MCB per Circuit, 30 mA RCD groups or RCBOs, phases); 1-phase or 3-phase supply; extra **Meters** (Night, H-tariff, Other).
- Two-stage cable routing in 3D, steered by user-drawn attic areas, with Waypoints and box drags as the user's controls.
- Conductor-level wiring: cable types and core roles, colours, **Spare cores**, **Joints** and Wago counts.
- Rule checks with Warnings and **Suggested fixes**.
- Bill of materials with CSV export and an A4 print.
- Snapshots: save, restore and branch from any saved state.
- Still to build for v1: a light suggestion (Milestone 6), Wi-Fi, Ethernet and other low-voltage cables (Milestone 7), and the on-site toolkit: wall sheets, board documents and labels, an offline hosted app and the initial verification sheet (Milestone 8); see [Roadmap](#5-roadmap).

### Out of scope for v1

- AI inside the tool.
- Automatic wall detection from the image (planned after v1, as its own milestone).
- A drag-and-drop DIN rail layout of the board; the user lays out the rails in a vendor tool. The protection suggestion, its parts in the BOM and the board documents (Milestone 8) are in scope.
- Sub-boards. The **Supply cable** (meter to board), outdoor trenches and underground cable come after v1 (Milestone 9).
- Routes in floors and slabs.
- Derating for bundled cables (decided on site).
- Real product catalogs and article numbers.
- Renovation of existing installations. A slice of as-built records (site checklist, wall photos, cable finder) comes after v1 (Milestone 9).
- Several users, cloud hosting, accounts.

## 2. Architecture and data

### Stack

| Part | Choice |
| --- | --- |
| Language | TypeScript everywhere |
| Repository | pnpm monorepo: `packages/engine` (pure TS, no UI) and `packages/app` (the web app) |
| Engine | Plan schema in zod (the single source; a JSON Schema is generated into `packages/engine/schema/plan.schema.json`), plan edits, derived Walls and rooms, topology, router, wiring, protection, rule checks, BOM |
| App | React, Vite, Zustand, shadcn/ui on Tailwind, light and dark theme, system font |
| 2D plan | SVG rendered by React; view matrix, snapping and picking in pure TS |
| 3D view | three.js through react-three-fiber and drei |
| Routing | The engine's router in a Web Worker |
| Files | File System Access API (a folder) on Chromium browsers; zip download and upload (fflate) everywhere |
| Tests | Vitest (engine and app modules), Testing Library in jsdom (components), Playwright on Chromium (acceptance and timing specs) |
| UI text | Typed English message catalog (`packages/app/src/messages/en.ts`) read through `t(key)`; a missing key fails the typecheck |
| License | GPL-3.0 |

There is no database. Undo history, selection and view state live in the app; the engine API is a set of pure functions over a `Plan` value.

**Engine rule:** topology, routing, cable sizing, protection, rule checks, conduit suggestion and the BOM are pure functions of the plan, with no DOM, clock or randomness. Each has unit tests on fixed sample projects, and the acceptance houses check that a shuffled plan gives the same result.

### Data model

`plan.json` is the Working state. It is validated against the schema on every open and save. Lengths and positions are integer millimetres everywhere; the length unit only sets how lengths are shown and how a bare typed number is read.

**Schema version 3.** A plan from an older version is upgraded on open (versions 1 and 2 are upgraded step by step, and the old version is kept as a Snapshot "Before upgrade to schema v3"); a plan from a newer Wirepath is refused rather than read with fields dropped. Wirepath is before 1.0, so schema changes that only add fields with defaults ship without a migration.

**What is saved and what is derived** ([ADR-0003](adr/0003-what-plan-json-holds.md)):

| Tier | What | Saved? |
| --- | --- | --- |
| Input | Everything the user draws and sets: Levels, Underlays, Spaces, Wall faces, Room dividers, Openings, attic areas, devices, Device groups, Waypoints, Meters, Circuit groups, settings, the catalog and rule set copies | Saved |
| Accepted result | Walls, Room junction boxes, Circuits, RCD groups, **Switched outputs**, Cables, Routes, **Route legs**; each object is either Locked or a **Proposal** | Saved, so the last accepted routes survive a reload |
| Derived | Conductors, Joints, Device, Deep and Connection boxes, Warnings, the Route summary, Drill points, Crossings, **Segments**, the BOM, the roof's proposed Eave faces | Recomputed on every read, never saved |

The catalog and the rule set are copied into each project when it is created, so a project gives the same results after Wirepath's built-in values change. Objects the user creates get never-reused counter ids (`device-12`); recalculated objects get ids derived from what they connect, so the same cable keeps its id across recalculation, Snapshots and git diffs.

**Entities in `plan.json`:**

| Entity | Key fields | Notes |
| --- | --- | --- |
| Project | `schemaVersion`, `name`, `meters`, `defaults`, `bomSettings`, `preferences`, `counters`, `lastSnapshotId` | `defaults`: ceiling height 2700 mm, wall thickness 100 mm. `preferences`: no-mixing of Cross-sections (on), neutral at switch (on), length unit (mm), routing weights, Wall-zone default (`vertical+upper`) |
| Meter | `id` (`main`, `night`, `h-tariff`, `other`), `phases` (1 or 3), `mainFuseA` | The main Meter is always first; the others at most once each |
| Level | `name`, `elevationMm`, `ceilingHeightMm`, `atticCablePlaneMm`, `roof` | The cable plane defaults to 250 mm above the ceiling. `roof` holds only what the user set (kind, pitch, Knee wall height, Locked Eave faces) |
| Underlay | `levelId`, `file`, `calibration`, `checkMeasurement`, `offset`, `alignmentPoint`, `opacity` | One per Level; the image is a separate file in the project folder, referenced by name |
| Space | `kind` (`room`, `attic`, `outdoor`), `roomType`, `name`, `polygon` (outline and holes), `wallZoneMode` | Exactly one `outdoor` Space per Level, with no polygon |
| WallFace | `levelId`, `a`, `b` | One straight segment the user drew |
| RoomDivider | `levelId`, `polyline` | No wall, no cables |
| Opening | `wallFaceId`, `type`, `kind` (door or window), `offsetMm`, `widthMm`, `heightMm`, `sillMm`, `hinge` (left, right, none), `swing` (face or partner) | Positioned on the drawn Wall face; cuts through the whole Wall |
| AtticArea | `levelId`, `kind` (`trunk`, `avoid`, `keep-out`), `polygon` | **Trunk area**, **Avoid area**, **Keep-out area** |
| Device | `type`, `mount` (`ceiling`, `wall`, `exterior-wall`), ceiling: `position`; wall: `wallFaceId`, `offsetMm`, `heightMm`; `spaceId` (derived); overrides of `gangs`, `designLoadW`, `continuous`, `ipRating`, `dedicated`, `direct`, `ending` | A wall device moves with its face |
| DeviceGroup | `alignment` (horizontal or vertical), `deviceIds` (2 or more, in slot order) | Members stay ordinary devices |
| CircuitGroup | `name`, `kind` (lights or sockets), `roomTypes`, `breaker`, `crossSectionMm2` | The project's grouping table |
| Waypoint | `cableId`, `position` (3D), `end` (`from` or `to` for a moved Drop) | One cable per Waypoint; kept when its cable is gone |
| Wall | `faceIds` (1 or 2), `spans`, `thicknessMm`, `heightMm`, `material`, `locked` | Derived from the faces, saved Locked so thickness and material survive edits elsewhere |
| Box | `type` (`room-junction`), `position`, `spaceId`, `crossSectionMm2`, `locked`, `moved` | Only Room junction boxes are saved. A proposed box has a derived id; a box the user placed has `box-<n>` |
| Circuit | `label` (L1, S1, D1…), `name`, `user`, `groupId`, `meterId`, `breaker` (curve, A, poles), `crossSectionMm2`, `rcd` (group, rcbo, none), `rcdGroup`, `phase`, `deviceIds`, `lockedDeviceIds`, `lockedFields`, `starWiring`, `lockedOrder` | Meter, 30 mA, breaker, Cross-section and phase each carry their own lock |
| RcdGroup | `name` ("RCD 1"…), `meterId`, `ratingA`, `locked` | One Meter's Circuits only |
| SwitchedOutput | `circuitId`, `lightIds`, `switches` (device and gang), `mode` (travelers or impulse relay), `locked` | A gang is on one output at most |
| Cable | `type`, `circuitId`, `kind` (`feeder`, `hub-link`, `chain-hop`, `switch-cable`, `direct`), `from`, `to`, `locked` | Roles and core count are derived; routing ignores the type |
| Route | `cableId`, `legIds`, `waypointIds` | A cable with no path has no Route |
| RouteLeg | `kind` (`attic`, `drop`, `wall-zone`, `device-stub`), `path` (3D integer-mm polyline) | A **Ceiling run** is a `wall-zone` leg |

### Storage

A project is a folder ([ADR-0002](adr/0002-project-folder-snapshot-tree.md)):

```
plan.json                       the Working state
snapshots/<id>-<slug>.json      one full, read-only copy of the plan per Snapshot
<image file>                    each Level's Underlay image, under its own name
```

An image whose name clashes with a different file is stored as `name-2.ext`, `name-3.ext`…. Underlay images may be PNG, JPEG or WebP (checked from the file's bytes).

**Two storage modes:**

| | Folder project | Zip project |
| --- | --- | --- |
| Browsers | Chromium (File System Access API) | Every browser |
| Where it lives | The folder on disk is the project | In memory, in the browser tab |
| Saving | Autosave 1 s after each finished edit; Ctrl/Cmd+S saves at once | Download .zip (Ctrl/Cmd+S); never autosaves |
| Unsaved indicator | Status bar: "Saving…" / "Saved" | A dot beside the project name |

- **Opening:** Open folder (Chromium) or Open .zip. A zip whose files sit in one wrapping folder is unwrapped; `__MACOSX/` and `.DS_Store` are ignored. A new folder project needs an empty folder. The zip download is deterministic (fixed file times).
- **Folder safety:** before each write the app checks whether `plan.json` changed on disk; if it did, a dialog offers Reload from disk (replaces the Working state and the undo history) or Keep mine (overwrite). A failed save shows "Not saved: *reason*" (no access, disk full, folder gone, plan.json changed) with Retry and Download .zip.
- **Save to folder:** a zip project can move to an empty folder (project menu, Chromium only). All its files are copied, it reopens from the folder and autosaves from then on.
- **Recovery copy:** while a project has unsaved changes, a copy is written to the browser's IndexedDB 500 ms after each finished change (a zip project: all its files as one zip; a folder project: the folder handle and `plan.json`). The copy goes when the project is saved. After a reload, a crash or closing an unsaved project, the start screen lists each copy ("Unsaved changes in *name*, *time*") with Restore, Save to folder… (zip copies, Chromium), Download .zip and Discard. In a private window, or with storage blocked, no copy is kept.
- **Schema upgrades:** an older plan opens upgraded and is saved at once, keeping the original as a Snapshot ("Upgraded. The original is kept as a Snapshot."). A plan from a newer Wirepath, or one that fails validation, opens a full-page error that lists every problem with its JSON path.
- Leaving the page with unsaved changes asks first.

### Catalog

Generic types only, copied into each project. Values are typical, not a manufacturer's; outer and inner diameters vary by maker. The catalog is fixed in the UI: there is no catalog editor, so the user cannot add or change a type from any screen (the engine has a `setCatalog` edit, but nothing in the app calls it). What the user can change per object is listed with each object: device overrides in the Inspector, and a bigger cable type or Single cores per cable.

**Device types** (`packages/engine/src/defaults.ts`):

| Type | Kind | Design load | Mounts | Default height | Other defaults |
| --- | --- | --- | --- | --- | --- |
| Main board | board | 0 W | wall | 1400 mm | 3-phase; one per project |
| Ceiling light | light | 60 W | ceiling | at the ceiling | IP20 |
| Wall light | light | 60 W | wall, exterior wall | 2000 mm | IP44 |
| Socket | socket | 200 W | wall, exterior wall | 300 mm | 1 gang, IP20 |
| Switch | switch | 0 W | wall | 1050 mm | 1 gang, IP20 |
| Cooktop (3-phase) | appliance | 7200 W | wall | 800 mm | dedicated, direct, hardwired, 3-phase |
| Oven | appliance | 3500 W | wall | 600 mm | dedicated, direct, hardwired |
| Dishwasher | appliance | 2000 W | wall | 300 mm | dedicated, direct, socket ending |
| Washing machine | appliance | 2300 W | wall | 500 mm | dedicated, not direct, socket ending |
| AC unit | appliance | 2500 W, continuous | wall | 2200 mm | dedicated, direct, hardwired, C-curve breaker |
| Boiler | appliance | 2000 W, continuous | wall | 1800 mm | dedicated, direct, hardwired, B-curve breaker, IP44 |

Each device type also sets `dedicated`, `direct` and `ending` (socket or hardwired), all overridable per device; there is no power threshold. In 2D each type is drawn with a DIN EN 60617-11 style installation symbol drawn by Wirepath.

**Opening types:** Door 90 (900 × 2100, sill 0), Door 80 (800 × 2100), Passage (900 × 2100, not hinged), Window 120 (1200 × 1200, sill 900), Window 60 (600 × 1200, sill 900), Patio door (a window, 900 × 2100, sill 0), Fixed glazing (1200 × 1200, sill 900, not hinged). Hinged types default to hinge left, swinging toward the face they are placed on.

**Cable types** ([research](research/hu-cable-types.md)): **Sheathed cable** `MBCu (NYM-J)` 3×1.5, 5×1.5, 7×1.5, 3×2.5, 5×2.5, 7×2.5, 3×4 and 5×4, and **Single cores** `MCu (H07V-U)` 1.5, 2.5 and 4 mm², each with its outer diameter and sold in 100 m rings. There is no 4-core type (a 4-core NYM-J has no blue core), so where 4 cores would do the pick lands on a 5-core with a Spare core. The Hungarian trade name comes first everywhere.

**Conduit types** ([research](research/mu-conduit-sizes.md)): rigid PVC only. MÜ III (very light, named by inner Ø) 13.5, 16, 23, 29, 36 in 2.5 m sticks; MÜ II (light) and MÜ I (medium), named by outer Ø, 16, 20, 25, 32, 40, 50 in 3 m sticks. Inner diameters are the smallest-bore maker's, so fill errs on the safe side.

### Rule set

The rule set is data in the project, not code: each rule has an id, scope, check name, parameters, message, source and a `verify` flag. The v1 rule set is "HU default", based on MSZ HD 60364 with DIN 18015-3 installation zones. A rule with `verify` set is an **Unverified rule** until the user confirms it for the project. Every rule number can be overridden per project; lists (the IP44 room types) are fixed in v1. The rules and their numbers are in [Rule checks and Warnings](#38-rule-checks-and-warnings).

## 3. Functionality as built

### 3.1 App layout

All views show the same Working state; an edit in one updates the others. Hover help on every control uses tooltips. The app has a light, a dark and a system theme (the choice is kept in the browser).

**Start screen.** Shown until a project is open.

- **New project ▾:** From the sample house, or Empty (both kept in the browser tab; download a .zip to keep them). On Chromium also New project in a folder… and Sample house in a folder… (an empty folder). An empty project is "Untitled project" with one Level, "Ground floor", at elevation 0, and opens with only the 2D plan showing.
- **Open project ▾:** Open folder (Chromium) and Open .zip.
- **Reopen** the last folder project (Chromium; one recent project, with Forget). Reopening asks for folder access again.
- **Unsaved changes:** the recovery copies, see [Storage](#storage).

**Main tabs:** Plan | Circuits | BOM. Each opening of a project starts on Plan with the Inspector closed and the bottom drawer peeking.

**Top bar**, left to right:

1. The wordmark.
2. **Project menu** (the project name): rename the project, its storage mode, Download .zip, Save to folder… (zip projects), Close project, Project settings…, and Units (mm, cm, m).
3. **Level menu:** each Level with its elevation, the top Level's attic, and Add Level above.
4. The main tabs; on the Plan tab also **Plan | Both | 3D**, the **Inspector** button, the **Route summary** and **Re-optimize**.
5. On the right: **Warnings (n)**, **Snapshots**, Undo, Redo, **Shortcuts (?)** and the theme menu.

**Stage (Plan tab).** Plan shows the 2D plan, 3D the 3D view, Both the two side by side (2D left) with a draggable divider (20–80 %, arrow keys move it 5 %). The tool rail stays in every layout; arming a drawing tool while only 3D shows brings the plan back, and arming one on another tab switches to Plan. Panel layout, camera, Routes, Roof and Show Levels last for the browser session and are not saved in the project.

**Bottom drawer** (Plan tab). Peeks 48 px above the status bar with the toggles **Routes** (on), **Roof** (off), **Attic areas** (on; hides the Trunk, Avoid and Keep-out areas in 2D and 3D, and comes back on when an attic area tool is armed), **Isolate**, **Show Levels up to** (All or a Level), and a Circuits line ("Circuits ●●● all 21 shown"). While Routes is on it opens (340 px) to the **Circuit legend**: three columns, Lights | Sockets | Appliances, one row per Circuit with its colour, code, name and cable count. Hover lights the Circuit's cables in 2D and 3D, a click hides or shows it, a double-click shows only it; Hide all / Show all sits above.

**Inspector.** A drawer from the right that takes its own column (20 rem), so the plan never sits under it. It opens on a selection, when a drawing tool is armed, on a route pick, or from the Inspector button (which, with nothing selected, shows the tool, the Opening and device types, Level, Underlay and Roof sections). It closes only with × or a swipe; Esc stays with the tools. It shares the right column with the Warnings list: opening one closes the other.

**Status bar**, left to right: the tool hint (or the 3D help text while only 3D shows: "3D view: drag orbits, right-drag or Shift-drag pans, scroll zooms. Click a run to edit its route; drawing is in 2D."), the tool's status (refusals, the snap taken, a typed value, notices), "Routing…" while a run is under way, the save status, and the Underlay scale ("1 m = N px").

**Isolate** focuses the selected room, or the selected device's room: the rest goes under a veil in 2D, and in 3D the camera frames the room and the rest fades, cables included. For a device with cables the default is **Supply path** (the ▴ menu picks Supply path or Room): the Feeder, the Hub links through each box, the chain to the device and, for a light, its switch cables stay lit, everything else fades, and the Inspector lists the path ("Main board → Light · Living · 6 cables · 44.0 m", one row per cable; hover lights one, a click isolates it, Show all ends it). Supply path needs Routes on; turning Routes off ends it. The Outdoor area cannot be isolated.

**Undo and redo.** Up to 200 steps. One step is one finished gesture or one edit; a gesture that changes nothing makes no step, and a new edit clears redo. The routes a routing run returns are folded into the step that caused them; Accept on a Re-optimize preview is its own step. View and selection are outside the history. Restoring a Snapshot and Reload from disk replace the history.

### 3.2 2D plan editor

The plan shows one Level at a time, in **Floor** or **Attic** mode (the Floor | Attic toggle; Attic only on the top Level; each button shows the other view's Warning count). PageUp / PageDown step through the Levels, the attic being the step above the top Level. Changing Level selects Floor mode and the Select tool. In Attic mode Wall faces are dimmed and devices, Openings and the Underlay are hidden.

**Tool rail**

| Mode | Tools (key) |
| --- | --- |
| Floor | Select (V), Pan (H, or hold Space, or the middle mouse button), Calibrate (C), Wall face (W), Rectangle room (R), Room divider (D), Room (M), Opening (O), Device (E), Box (B) |
| Attic | Select (V), Pan (H), Eave face (E), Trunk area (T), Avoid area (A), Keep-out area (K) |

Changing tool clears the selection. The Inspector's tool section shows the tool's name, key and hint.

#### Levels

- **Add Level above** (Level menu) adds a Level at the top Level's elevation plus its ceiling height, with the same ceiling height, named "Level *n*". The roof and the attic areas move up to the new top Level, where the Eave faces are proposed afresh.
- The Level section edits name, elevation and ceiling height, and for every Level above the ground its **Floor thickness**, derived as elevation − (the Level below's elevation + its ceiling height). Editing it moves that Level and every Level above it.
- The attic belongs to the top Level, with no Level of its own. Its **attic cable plane** defaults to 250 mm above the ceiling and is measured from the Level's floor, so a later ceiling change does not move it; the Roof and attic section edits it directly or as the **Attic floor thickness** (plane − ceiling).
- **Remove Level** (not with fewer than 2) removes everything on it (its Spaces, Underlay, Wall faces, Room dividers, attic areas, and the Openings, devices, Walls, boxes and cables that hang off them) and takes the removed devices out of their Circuits, as one undoable edit.

#### Underlay and calibration

- **Load image** (PNG, JPEG or WebP), one per Level. On a Level with no Underlay the image stays in memory, uncalibrated and drawn 10 m wide, and Calibrate is armed; the file is stored with the first Calibration.
- **Calibrate:** drag from A to B along a known edge (a 4× loupe shows the pixels under the pointer; dragging near an end moves it), type the real length, Enter. On the first Calibration point A lands on the plan origin, which never moves afterwards, and the opacity becomes 50 %.
- **Check measurement:** a second edge and its real length; the card shows "% off", and more than 2 % off raises a Warning whose row opens Calibrate on the check edge.
- **Recalibrating a Level that has been traced** asks: Scale plan with image (preselected; positions of everything on the Level scale about the origin, heights never; one undo step) or Keep plan, move image (only the Underlay changes).
- The Underlay section shows the scale ("1 m = N px") and has opacity (0–100 %), Move image, Set alignment point / Clear, Align to ground Level, Calibrate, Replace image (keeps calibration and placement) and Remove (keeps everything traced).
- **Alignment point:** a click on a feature that every Level's plan shares (a stairwell corner). Align to ground Level moves only this Level's image so its point lies on the ground Level's; the traced Wall faces never move.

#### Wall faces and Walls

- The user draws only **Wall faces**; the tool pairs parallel faces (within about 2°) 50–700 mm apart into a **Wall** and measures its thickness. A face may pair with several faces along its length, one Wall per overlapping stretch, the nearest partner winning.
- A stretch of face with no partner is a Wall of one face: it uses the project default thickness (100 mm) and raises "Unpaired Wall face stretch", unless it lies inside another Wall (a corner or T-junction).
- **Wall face tool, pair mode** (the default; W switches to single mode): two clicks draw a face, then the partner is set by a typed thickness, else the wall edge found in the image (within 10 px), else the nearest preset thickness (10, 12, 20, 25, 30, 38, 50 cm; buttons on the options bar), else the pointer's distance. A partner outside 5–70 cm is refused; Enter with nothing typed keeps a single face. The next face continues from the last end, its partner trimmed to meet the last partner at the corner, and the joints of separately drawn Wall pairs are closed (L-corner, T-junction, thickness step).
- **Single mode:** click corners, one face per segment; ending on the first corner closes the loop; Enter finishes; a typed length fixes the segment.
- **Snapping** (10 px reach; Alt turns it off): endpoints, faces, 0/45/90° from the last corner, face extensions and alignment with other corners. The face under the pointer wins over an endpoint that is not on it. Over an Underlay, a far Wall's guide line pulls a corner only when that Wall's end or corner is within 700 mm.
- **Editing with Select:** dragging a corner moves only that point; it sticks to the line of a face that meets there and breaks free past a tolerance (16 / 26 px), and joined faces and T-junction ends follow. Dragging a face's midpoint handle moves the face straight across in 10 mm steps (Alt: whole mm). When an edit shortens a face, a T-junction end past its new end stays where it is (its room then raises "not enclosed"), and Openings and wall devices past the end are pulled back onto the face with a one-time note.
- **Inspector:** a face's length (end b moves) and direction (0.1° steps); a Wall's thickness (5–70 cm) with "Stays in place" choosing which face keeps its position; length, height (the Level's ceiling height) and faces. Deleting faces deletes their Openings and wall devices.

#### Rooms, Room dividers and the Outdoor area

- **Room tool:** a click inside a closed loop of inner Wall faces and Room dividers makes a room of type Other and focuses its Room type picker. An open loop is refused ("Not enclosed: close the gap or draw a Room divider") with the free ends marked. The gap between the two faces of a Wall is never a room; a room inside another is a hole in it.
- **Rectangle room:** drag corner to corner (typed width, Tab or X for the height) to add four faces and a room in one step; refused on top of existing faces ("Use Room (M)").
- **Room types:** kitchen, dining, living, bedroom, bathroom, wc, hallway, stairs, pantry, office, utility, laundry, closet, workshop, garage, shed, other (outdoor is only the Outdoor area). Labels and suggested names: [`docs/reference/room-types.md`](reference/room-types.md). The name is the type's label, numbered only when the type repeats ("Bedroom 1", "Bedroom 2"); numbers come from a per-type counter and are never reused; a name the user typed is never changed. The Room section shows type, name, the Wall-zone override and the area.
- A room follows its loop when Wall faces or dividers move (the outline is re-traced inside every edit; drag previews skip it). When the loop no longer closes, the room keeps its last outline and raises "*Room* is not enclosed" (a dashed amber outline; no floor in 3D).
- **Room divider:** a line with any number of corners from a Wall face or divider to another; no wall and no cables. When it cuts a room, a dialog asks which part keeps the room's id, name, type and devices (the larger part preselected and highlighted; Enter accepts; Cancel or Esc reverts the divider). The other part becomes a new room of the same type with the type's next number, and its devices move there. Split and divider are one undo step.
- **Merge:** when an edit removes the line between two rooms, a dialog asks which room to keep (the larger preselected) and says how many devices move; Cancel reverts the edit.
- **Outdoor area:** each Level has exactly one, named "Outdoor" (renamable), created with the Level, never drawn or deleted. It is hatched once the building outline closes and holds the devices on outer faces; its Inspector lists them.
- Rooms and Walls are not deleted with Delete; a room goes when its faces go.

#### Openings

- **Opening tool:** the armed type (default Door 90) goes on the nearest Wall face within 300 mm, centred on the pointer; dragging along the face sets the width (at least 100 mm), or a typed length does. Jambs snap to face ends, other jambs (also on the partner face), wall gaps in the image, and 5 cm steps. F flips the swing, G cycles the hinge (left, right, none).
- An Opening sits on the drawn face, not on the recomputed Wall, and cuts through the Wall band onto the partner face. Touching Openings are fine; an overlap (on either face of the Wall) or one running past the face is refused. A double door or window is two Openings.
- **Select:** slide an Opening along its face or onto another face; jamb handles resize it; Shift-click adds Openings of the same type. Moving to another face resets the swing.
- **Inspector:** width, height and sill show the catalog value in grey; an override shows a dot, the catalog value and Reset; hinge and swing. Several Openings of one type are edited together as one undo step.

#### Roof and attic

- A top Level whose outer Wall faces belong to Walls always has a roof: a 35° gable with a 300 mm **Knee wall height** until the user changes it. Its **Eave faces** are proposed on every read from the walls: the outer Wall faces along the building's long axis (the long side of those faces' smallest bounding rectangle; faces within 10° of it). A face that belongs to no Wall carries no roof. Only the values the user changes are saved, and the Eave faces only once the user picks or unpicks one, which Locks them (the padlock unlocks them back to the Proposal).
- **Roof and attic section** (top Level): Gable or Flat, pitch (gable), Knee wall height, attic cable plane, Attic floor thickness, Eave faces ("N proposed" or "N marked", Pick, padlock), and the Headroom shading switch with its legend. A Level with no roof faces shows Add roof.
- **Eave face tool** (Attic mode): a click toggles a face as an Eave face, Locking the set; Eave marks show in Attic mode.
- **Headroom** = Knee wall height + tan(pitch) × the distance to the nearest Eave face (a flat roof: the Knee wall height everywhere), shaded in Attic mode in three bands: under 0.5 m, 0.5–1.2 m, 1.2 m and over.
- A gable roof with no Eave face raises "Roof has no eaves". A roof that would rise more than 10 m above the cable plane is drawn cut off at 10 m and raises "Roof too steep to draw"; the pitch is never changed.

#### Attic areas

- Drawn in Attic mode with one tool per kind (Trunk, Avoid, Keep-out): click corners and close on the first corner or with Enter (at least 3), or press and drag for a rectangle.
- **Snapping** (10 px; first match wins): other areas' corners and edges, Wall faces (ends, faces, extensions), Headroom band lines (while shading is on), then a 10 cm grid. Angles snap to 0/45/90° from the nearest Wall face; Shift frees the angle, Alt turns snapping off.
- A self-crossing polygon or an area under 0.05 m² is refused. An area with part of it outside the building (the top Level's rooms and paired Wall bands) raises "Attic area outside the building".
- **Select** drags an area whole, by a corner, or by an edge (which stays parallel); double-clicking an edge adds a corner; Delete removes the picked corner (down to 3) or the area. The Inspector shows kind (changeable), area and corners.
- The **Attic areas** switch in the bottom drawer hides them in 2D and 3D and makes them unclickable; routing does not change.

#### Devices

- **Device tool:** pick a type in the Inspector (grouped Board, Sockets, Switches, Lights, Appliances; default Socket). A click within 300 mm of an inner Wall face hangs a wall device there, on an outer face an exterior-wall device (in the Level's Outdoor area), at the type's default height; the offset moves in 5 cm steps (Alt: whole mm) and the distances to both face ends show. A click elsewhere in a room places a ceiling device at the Level's ceiling.
- **Ceiling snapping** (10 px; Alt off): the room centre, else per axis the nearest room guide (vertical and horizontal lines at ½, ⅓, ⅔, ¼ and ¾ of the room's bounding box, drawn only inside the room; the guides not taken show faintly, and the status bar names the one taken) or another device's x or y.
- **Refused** with a status-bar hint: a second main board (its catalog entry greys out once placed; after placing it the tool arms the next type), a mount the type does not allow, a wall mount with no default height, a click outside the building that is not on an outer face. A wall device placed or dragged over an Opening goes 200 mm above its head (a light over a door), or below a window's sill when the head is too close to the ceiling (each at least 100 mm from floor and ceiling); it is refused when neither fits.
- A wall device stores its face, offset and height, so it slides along the face and moves with it; dragging moves it along its face or onto another face of the same side. A device's Space is derived inside every edit; a ceiling or wall device outside every room raises "Device outside any room", and an Opening placed over a device raises "Device inside an Opening".
- **Inspector:** the room; position (X / Y, or along face, height and face); and the overridable values: Gangs (sockets and switches, 1–4), Design load, Continuous, IP rating, Dedicated, Direct, Ending. Catalog values show in grey; an override shows a dot, the catalog value and Reset. The IP rating is a list (Type default, then IP20, 22, 23, 40, 43, 44, 54, 55, 64, 65, 66, each with its typical use) with a line that explains both digits ("IP44: Dust: wire (≥ 1 mm) · Water: splashing water"). Shift-click selects more devices of the same type, edited together as one undo step.
- A project has exactly one main board; with none, the Warnings list shows a "No main board" note.

#### Device groups

- A wall device (any kind but the main board) placed within 100 mm, centre to centre, of another on the same Wall face joins its **Device group**, or starts one with it. A new group of the **Same kind** is **Horizontal**, of different kinds **Vertical**; a group it joins keeps its alignment. Alt places the device apart. The ghost shows the whole group as it will be.
- **Horizontal:** members side by side at one height, one box (71 mm) apart, before the first or after the last member; at most 5 positions (a socket or switch takes one per gang, any other device one); a full frame is refused. **Vertical:** members on one line (one offset), each at its own height (by default its type's), no two closer than 71 mm.
- Clicking a member selects the whole group; dragging moves the whole group (refused if a member would land in an Opening or the group is longer than the face). Alt-drag pulls one member out as a plain device. A plain device dropped within reach of another joins it. A group left with one member is a plain device again, where it stands.
- **Device group section** (Inspector): Alignment (switching lays the members out again from the first member, which stays put), the group height (Horizontal) or each member's height (Vertical), each member's type (overrides are dropped), Delete one member (the others stay), Edit, and **Ungroup** (every member stays where it is). Edit, or a click on a member's icon in the selected group's drawing, opens that device's own editor (its Gangs, design load, IP rating…) with a back button; the whole group stays selected.
- **On the plan:** one outline per group; members all of one kind draw one symbol with a badge counting positions (a 1-gang and a 2-gang socket show 3), mixed kinds one icon per member. The selected group is drawn expanded, one icon per member, with its heights.
- Members stay ordinary devices, each with its own type, Gangs, Circuit and Device box; the BOM buys one frame per group ([BOM](#39-bill-of-materials)).

#### Switch links on the plan

- Selecting a switch (or a group holding switches), in 2D or 3D, highlights every light it turns on; a switch of 2 or more gangs puts the gang number on each light. There are no lines from switch to light.
- The switch's Inspector lists each gang's lights with Unlink, an **Add light…** list (the lights on the switch's Level, by room) and **Pick on plan**: clicks on lights in 2D or 3D link or unlink them without changing the selection; Esc or Done ends it. Each change is one undo step, Locks the link and re-routes.
- **Add switch** for a light no switch controls is offered on the Circuits page (switch notes, the Switch links tab and the box Inspector).

#### Boxes

The **Box tool** places a Room junction box where you click: in the room under the click, 160 mm in front of the nearest face (within 24 px) and 300 mm below the ceiling, or outdoors beside an exterior Wall, 2 m up. With Cross-sections kept apart it places one box per Cross-section the Space's Circuits use. Moving and removing boxes: see [Editing routes](#editing-routes-and-boxes).

#### Selected devices and their routes

Selecting a device or a group lights its own cables (its Supply path and every cable ending at it) while every other route fades to 30 %, in 2D and 3D. With Routes off, the selected devices' Circuits are drawn as straight box-to-box lines instead.

### 3.3 3D view

The 3D view shows the same Working state and follows each edit. Drawing stays in 2D; route and box editing work in both.

- **What it draws:** every Level at its elevation; see-through Walls with Openings cut through (glass in windows); an opaque ground slab and see-through upper slabs; room floors in their 2D colour (none for a room that is not enclosed) and Room dividers as lines on the floor; devices as boxes with their 2D symbol on the front (socket and switch boxes as wide as their gangs); the attic floor, the roof (knee walls on Eave faces, gable infills on the other outer faces, a lid on a flat roof) and the attic areas as tinted plates on the cable plane; routes as rods in their Circuit's colour, side by side where they share a run, non-attic runs dashed; Drill points as rings; Crossings as amber bands labelled "Crossing · N"; Room junction boxes as amber cubes (a box the user placed with a dark outline); a ground plane.
- **Camera:** drag orbits, right-drag or Shift-drag pans, scroll zooms. The camera row has **ISO ▾** (a split button with SW, SE, NE, NW, plan north up; repeats the last one chosen, SE first), **Top** and **Front**. Double-click frames an object. A still right-click lists everything under the pointer, to reach an object hidden behind another.
- **Picking:** a click selects a device, Opening, Wall, room floor, divider or attic area in the Inspector; with Routes on, also a run, Drill point, Crossing or box (devices win).
- **Switches** (bottom drawer): Roof (off when the plan first opens in a session), Attic areas, **Show Levels up to …** (hides the Levels above the one picked, independent of the 2D Level), Routes.
- **Isolate** frames the room or Supply path and fades the rest, cables included.
- A Warning row frames its objects in 3D when 3D is showing; the "Roof too steep to draw" row turns the roof on, shows all Levels and frames it.

### 3.4 Wiring topology

The house uses the room-hub model ([ADR-0001](adr/0001-room-hub-wiring.md)). One pure engine function proposes, inside every edit, the Circuits, Switched outputs, Room junction boxes, the wiring order, the Cables (by kind and endpoints), the protection and the RCD groups. It never overrides a lock.

**Distribution**

- **Feeder:** one cable per **Circuit** from the main board to the first Room junction box it serves.
- **Hub link:** continues a Circuit from one Room junction box to the next.
- **Direct connection:** a cable from the board straight to one device. Every Direct connection is a **Dedicated circuit**.
- **Socket chain:** sockets wired socket to socket from a Room junction box; a Circuit may have several chains from one box.
- **Light chain:** the lights of one Switched output, looped through the fittings' terminals from the box.
- **Switch cable:** one cable from the box to each switch.
- **Order:** straight-line nearest neighbour from the board: the Feeder goes to the nearest box, Hub links on to the next nearest. Socket chains run around the room's Wall faces from the box; each Light chain is nearest neighbour from the box. A device has one Circuit, so a proposed chain stays in its room; the user can make a chain cross into another room by placing a box there.

**Circuits**

- Every room type is in one lights group and one sockets group of the project's **Circuit group** table, so no device is left off a Circuit. Lights and switches join a lights group; sockets and appliances that are not dedicated join a sockets group. Grouping uses the Room type, never the room name. A switch joins the Circuit of the first light it controls (a switch that controls nothing joins its room's lights group).
- A device whose type is dedicated (or direct) gets a Circuit of its own.
- Circuits are labelled in board order: L1… for lights groups, S1… for sockets groups (in the table's order), D1… for dedicated Circuits.
- The default table:

| Circuit group | Room types |
| --- | --- |
| Lighting – Kitchen/Dining | kitchen, dining, pantry, utility, laundry, closet |
| Lighting – Living/Bath | living, bathroom, wc, hallway, stairs |
| Lighting – Bedrooms | bedroom, office |
| Lighting – Outdoor | outdoor |
| Lighting – Other | garage, shed, workshop, other |
| Sockets – Kitchen | kitchen |
| Sockets – Living/Dining | living, dining, hallway, stairs, closet |
| Sockets – Bedrooms | bedroom, office |
| Sockets – Bathroom | bathroom, wc |
| Sockets – Utility | utility, laundry, pantry |
| Sockets – Other | garage, shed, workshop, outdoor, other |

Lights groups default to B10 on 1.5 mm², sockets groups to B16 on 2.5 mm². Wet rooms (bathroom, utility, laundry) get socket Circuits of their own through the Bathroom and Utility groups.

**Room junction boxes**

- One per room and **Cross-section** (no-mixing preference on, the default), or one per room (off). A box may hold Joints of several Circuits of the same Cross-section.
- Proposed 300 mm below the ceiling above the room's widest door, on the room side; a tie goes nearer the board. With no door, above the middle of the room's longest Wall face. A room's second box (its other Cross-section) sits 200 mm beside the first along the face. Two boxes in one room are named with their Cross-section, "Living box (1.5 mm²)".
- A proposed box is Locked once proposed, so it stays where it first appeared; an unlocked box follows the proposal.
- The user may place a box (Box tool), outdoors on an exterior Wall too; the devices of that Space and Cross-section then join it. Without one, outdoor devices hang off the box of the room behind their Wall.

**Switch links**

- The topology proposes **Switch links**: gang 1 of every switch controls all lights in its room that no locked link holds, and two switches in one room are two-way on one output. Gangs 2 and up start unlinked.
- A link the user changes is Locked (the whole Switched output); a Locked output with no lights means its gang controls nothing. An output whose last switch is deleted goes.
- **Add switch** (on the Circuits page) places a switch for a light: on the light room's inner face beside its widest door (then the door nearest the light), 150 mm from the jamb on the side with more free wall, at 1050 mm; a spot within 150 mm of another wall device moves on, away from the door, 100 mm at a time. A room with no door gets it on the wall nearest the house entrance; an outdoor light gets its switch inside, beside the entrance door nearest it.
- Two-way and intermediate switching use **Travelers** joined in the Room junction box; each switch has its own switch cable to the box. Switch-to-switch travelers are not in v1.
- An **Impulse relay** per Switched output is modelled in the engine (relay on the main board's DIN rail, **Pushbutton lines** riding the Feeder and Hub links, pushbuttons and relays in the BOM), but no UI sets it yet.
- Star wiring (one cable per light) is not offered: `Circuit.starWiring` is always false.

### 3.5 Routing

Cables are the only routed things. The router is a pure engine function, `route(input, previous?, affected?)`, over a plain routing input built from the Plan (no Underlays, no Snapshots). The app runs it in a Web Worker after every committed edit.

**Two stages**

1. **Attic stage** (the attic cable plane of the top Level): Feeders, Hub links and Direct connections. Searches the whole attic.
2. **Room stage:** chain hops and switch cables, from the Room junction box to the devices through **Drops**, **Wall zones** and **Device stubs**, and through the attic when that saves enough length against the **Drill point** cost.

**Attic areas** steer the router and keep no tie to any cable; adding, moving or deleting one re-routes.

| Area | Effect | Example |
| --- | --- | --- |
| **Trunk area** | Preferred: its edges cost less | Along the eaves, near the walls |
| **Avoid area** | Crossed only when there is no cheaper way; each pass is a **Crossing** | A walkway |
| **Keep-out area** | Never used | Chimney, hatch |

Areas may overlap; the strongest kind applies (Keep-out over Avoid over Trunk). Two project settings decide the rest of the attic (Project settings → Routing):

- **Attic outside any area:** Neutral (plain length cost, the default), Avoid (priced like an Avoid area), or Keep-out (never used, except the short way from the nearest Trunk or Avoid area to each Drop). With Keep-out and no Trunk or Avoid area drawn, attic cables get "No route found".
- **Allow Crossings of Avoid areas** (on by default): off, every Avoid area is treated as a Keep-out area.

To forbid crossing one walkway, the user changes its Avoid area to a Keep-out area; the router then goes around, or raises "No route found".

**Routing graph**

- **Attic lattice:** 100 mm on the top Level's cable plane, aligned to the dominant Wall face direction (the direction, mod 90°, with the most face length), 8-connected, clipped to the building (rooms and paired Wall bands). A lattice edge costs 100 straight or 141 diagonal whatever the rotation. Edges that enter a Keep-out area are left out; running along its border or ending on it is allowed. A detached part of the building (a garage) has its own attic, and nothing joins it to the house, so its Feeder gets "No route found".
- **Terminals** (boxes, devices, Drops, Waypoints) stay at their exact positions and join the 4 lattice points around them by escape edges. Every edge that is not a lattice edge costs its rounded straight length, `round(sqrt(dx² + dy² + dz²))` of its integer-mm ends.
- **Wall zones** exist on room faces only, sized after DIN 18015-3. Cables run on the zone centre lines: the upper and lower horizontal zones 300 mm below the ceiling and above the floor, and vertical zones 200 mm beside room corners and Opening jambs. The Wall-zone mode is a project default (vertical + upper zone) with a per-room override: vertical only, vertical + upper, or vertical + lower. A wall-zone leg or Device stub through an Opening is left out.
- **Drops and Device stubs:** every position along a face is a column: a Device stub runs vertically from the nearest horizontal zone to a device outside the zones, and a Drop runs from the upper zone up through a ceiling Drill point to the cable plane. A wall device is reached by a Drop straight above it continuing as its stub, or by a shared Drop and the upper zone; the Drill point cost decides.
- **A device under an Opening** (a socket under a window), whose stub up to the upper zone would cross it, is reached from the lower zone on that face, even where the room has no lower zone: down the vertical zone beside the nearer jamb, along the lower zone, and up a stub.
- **Partition crossings:** the upper zones of two rooms join straight through the Wall between them, with a Drill point.
- **Several Levels:** a **stacked-wall Drop** continues down a vertical zone through the floor (a ceiling Drill point of the Level below) into a room face of the Level below that runs the same way round within 100 mm; Feeders from a ground-floor board rise the same way. A ceiling device on a Level under another one is reached by **Ceiling runs**: straight out at a right angle from its room's nearest face at the ceiling, light to light with at most one bend, at twice their length cost and with no Drill point. Where faces do not line up: "No route found".
- **Outdoor devices** are reached from the room face behind them by a Device stub through the exterior Wall, with a Drill point in the middle of the Wall. An outdoor box within 300 mm of an outer face is reached by a Drop on the inside face above it plus that Drill point.

**Costs** (defaults; Project settings → Routing; integer mm-equivalents and percent of the length cost)

| Weight | Attic stage | Room stage |
| --- | --- | --- |
| Edge already carrying a cable | × 0.4 | × 0.9 |
| Drill point | + 3000 | + 1500 |
| 45° bend | + 150 | + 150 |
| 90° bend | + 300 | + 300 |
| Trunk area | × 0.5 | (attic edges only) |
| Avoid area | × 10 | (attic edges only) |
| Headroom under 0.5 m | × 1.5 | (attic edges only) |
| Headroom 0.5–1.2 m | × 1.2 | (attic edges only) |

Feeders, Hub links and Direct connections use the attic-stage weights, chain hops and switch cables the room-stage ones; the area and Headroom factors apply to every attic edge, whichever the cable. A Drill point is part of its edge, so a hole another cable already passes costs the shared share. The Drill point cost is a flat value per stage; the edge through a Wall also costs its length. A cable with a Waypoint inside a Keep-out area may cross it at × 1000 and raises "Route through keep-out". Changing any weight re-routes everything.

**Search**

- Integer-cost A\* on (point, direction) states, so bend costs are exact. The heuristic is an exact lower bound per goal, at the lowest price the current weights allow, so it stays admissible as the user edits them. Each search is first bounded to its ends' box plus a 2 m margin.
- **Trunk proposal:** an internal Steiner tree (Takahashi–Matsuyama) from the board to every box and direct-connection Drop gives an "on proposal" discount equal to the shared-edge price, so Feeders bundle into shared runs. A board on a Level under another one has no Drop of its own: the proposal starts where the first routed cable from the board rises onto the cable plane. Never saved or shown.
- **Order and rip-up:** attic-stage cables first, then room-stage ones; within each, farthest first (integer straight-line mm from the board to the cable's farther end, tie-break cable id). Then up to 3 rip-up-and-reroute passes, stopping when nothing changes; the pass with the lowest total cost is kept, not the last.
- **Deterministic:** integer costs, no `Math.hypot`, `sin` or `cos` in costs, heap tie-break on (f, h, state index), fixed neighbour order, no time budgets inside the algorithm.

**Hard constraints:** no route through a Keep-out area (unless a Waypoint is inside it) or an Opening; Drops are vertical; no Joints in the attic, so an attic route is a plain path per cable.

**Incremental routing**

- After every committed edit (on release, never during a drag), only the affected cables re-route, farthest first against the others' kept routes, with one rip-up pass among them. A cable is affected when it is new, its ends or Waypoints changed, it has no saved Route, or its path or its two ends' bounding box plus 1 m overlaps the edit's dirty region (the old and new footprint of every Wall face, room face, Opening, cable end, attic area, building outline and Headroom band the edit changed; a Level whose floor or ceiling moved is dirty as a whole).
- A full route runs instead when the weights or the Wall-zone default change, a Level is added or removed, a cable plane height changes, or more than half the cables are affected.
- While routing runs, the old routes stay drawn with the affected cables dimmed and "Routing…" in the status bar; a new edit supersedes a running one. The result is folded into the edit's undo step.
- Opening a project or restoring a Snapshot shows the saved routes as they are and routes only cables with no saved Route.
- The same saved routes plus the same edit give the same result; an incremental result need not equal a full route.

**Re-optimize** splits every Circuit group again from scratch, re-proposes unlocked phases and RCD groups, and runs the full router keeping Waypoints, Locked devices and boxes. If the result costs less, the app draws it over the current routes (current dimmed) with its gain, for example "−12.4 m cable, −3 Drill points, Trunk share +8 %", and offers Accept (one undo step) or Discard; any Plan edit discards the preview. When the new split changes the Circuits, the preview says "Circuits split and phases balanced again". If nothing is better, the status bar says "No better routes found."

**Route summary** (top bar, while Routes is on; derived, never saved): total cable length in metres with one decimal, the Drill point count, the Trunk share (attic cable inside Trunk areas, whole percent) and the "No route found" count (hidden at 0), each with its change since the previous result in this session; the full text is in a tooltip. Re-optimize sits beside it.

**Worker:** each run carries a generation number and stale results are dropped; a superseded full run is stopped (`worker.terminate()`) and the worker respawned. Budgets checked by the timing specs: a full route or Re-optimize under 3 s on each acceptance house, no main-thread task over 100 ms while routing, and everyday incremental edits within 100 ms on the sample house and fp-01 and 300 ms on fp-02 and fp-03 (opt-in performance run).

**Routes layer.** Drawn in 2D and 3D from the saved Routes plus the derived Drill points and Crossings. Each cable is in its Circuit's colour (one shared palette, in board order), side by side where cables share a run; in 2D attic runs are solid and wall-zone runs dashed, Drill points are rings, Crossings amber bands labelled "Crossing · N", Room junction boxes amber squares. Cables being re-routed show dimmed.

**Picking a route** (Select tool, Routes on). A click takes, in order: a Waypoint or drag handle, a device, a Room junction box, a Drill point, an Opening, a corner, a Crossing, a run (with every cable on it), then a Room divider, a Wall face, a Wall, a room, the Outdoor area. A route pick clears the selection; the Inspector heads it like "Attic run · 1.9 m · 1 cable here" (or Wall-zone run, Drop, Device stub, Drill point "through the ceiling", Crossing "through an Avoid area", Room junction box, Waypoint) and lists one row per cable (Circuit code, kind, from → to, length in metres): a row click isolates that cable, hovering lights it, and everything not picked fades. Back, Esc, a click on empty plan, a selection or another tool ends the pick. In Attic mode, routes are picked before attic areas.

#### Editing routes and boxes

The user steers routes with **Waypoints** and Room junction boxes, the only routing locks. Every drag is one Plan edit: it re-routes and undoes as one step (a toast offers Undo for 6 s).

- **Drag a run:** pick an attic or wall-zone run of at least 300 mm and drag its ⊕ handle: every cable of the run gets a Waypoint at the drop point. Alt-drag on any run moves only the cable under the pointer. A drag snaps to the 100 mm lattice and stays on its plane: the attic plane, or a wall zone, where it slides along the nearest room face of the Level. A new Waypoint goes into its cable's Waypoint order where the run was grabbed. In 3D the camera pauses during the drag.
- **Waypoints** show as ◆ (red inside a Keep-out area; a dot where several cables are locked). Dragging one moves it. "Release to remove the Waypoint" shows when it is within 220 mm of every locked cable's route without it (asked of the routing Worker when the drag starts; for a moved Drop, "Release to put the Drill point back"). A Waypoint is also removed with Delete, Remove Waypoint in the Inspector, or Remove all on a cable row. A Waypoint whose cable no longer exists (a chain reordered, a device moved to another Circuit or deleted) is kept and raises "Waypoint has no cable".
- **Move a Drop:** dragging a Drop or its Drill point moves the hole in the ceiling (a Waypoint at ceiling height, recording the cable end it moves); that end then runs along the wall zone to the new hole. The Inspector names it "Drill point · moved by you" with Put the Drill point back. A ceiling light's own Drop, Device stubs and a ceiling light's short run up to the plane have no handle.
- **Move a box:** a picked box shows a ring: its middle drags the box (100 mm lattice, at its height), the ring drags its Drill point. A moved proposed box is Locked (closed padlock, "Moved by you, so locked here", Unlock; unlocked, it follows the proposal again); a box the user placed just moves. The same drags work in 3D.

### 3.6 Cables, Conductors, Joints and boxes

Research: [`docs/research/hu-cable-types.md`](research/hu-cable-types.md).

**Cable type and core roles**

- Every cable is a Sheathed cable (`MBCu (NYM-J)`) unless the user switches it to Single cores (`MCu (H07V-U)`, one wire per role, no Spare cores). Both choices are per cable and Locked.
- Roles per cable kind: Feeder and Hub link: L, N, PE plus the cores riding through; socket chain hop: L, N, PE; light chain hop: Ls, N, PE; Direct connection: L, N, PE; a 3-phase device: L1, L2, L3, N, PE. A chain hop carries what every device after it needs.
- Switch cable: L, PE and one **Switched line** (Ls) per one-way gang, plus N when neutral-at-switch is on (the default). A two-way gang has a common (L at the first switch, Ls at the last) and 2 Travelers per neighbour; an intermediate one 4 Travelers. An L comes from each Circuit the gangs light.
- **Riding cores:** a Switched line whose switch and lights hang off different boxes, an Impulse relay's Ls and Lp, and two-way Travelers ride the Circuit's Feeder and Hub links between the boxes they join (1 core per Ls or Lp, 2 per pair of Travelers). Travelers meet in the box of the lights they switch.
- The proposed type is the catalog Sheathed cable with the fewest cores that carries the roles, in the Circuit's Cross-section; extra cores are Spare cores. The user may pick a bigger type for one cable (Locked; its Spare cores show). A type with too few cores is kept and raises "Cable has too few cores".
- **Overflow:** roles past the largest catalog cable are split onto parallel Cables with the same ends: the first gets L, N, PE and as many extras as fit, each further cable its own PE and the rest, with Lp lines kept together. It raises "Cable core overflow", which names the cable kind. Example: 11 roles at 1.5 mm² become 7×1.5 (L, N, PE, 4 Ls) and 5×1.5 (PE, 4 Lp).

**Conductors and colours** (HD 308): one **Conductor** per core, Spare cores included, derived and never saved.

- 3-core: L brown, N blue, PE green-yellow. 5-core: brown, blue, green-yellow, black, grey; Ls, Lp and Travelers take black, then grey. The colour table also covers a 4-core type (brown, black, grey, green-yellow), which the default catalog does not have.
- 6 cores and more: green-yellow plus numbered black cores, with N on core 1 marked blue ("1 · N (mark blue)").
- 3-phase: L1 brown, L2 black, L3 grey.
- Single cores by role: L brown, N blue, PE green-yellow, Ls and Lp black, Travelers grey, L1 / L2 / L3 brown, black, grey.

**Joints** are only in Room junction boxes, Deep boxes and at device terminals, never in the attic. There is one Joint per Circuit per role in each box, so two Circuits are never joined by mistake and PE is never shared between Circuits; an Ls, Lp or Traveler joins only its own Switched output's. A Joint is sized by its conductor count: 2 → Wago-2, 3 → Wago-3, 4–5 → Wago-5; past 5, Wagos are linked by a jumper that takes a slot in each (6 → Wago-5 + Wago-3, 7 → Wago-5 + Wago-5). A conductor alone in a box is capped with a Wago-2.

**Derived boxes** (never placed by hand): one per wall device.

| Device | Box | Joints |
| --- | --- | --- |
| Socket, last in chain | Device box | its terminals |
| Socket, mid-chain | Deep box | 3 × Wago-3 (in, out, lead) |
| Switch | Device box | its terminals; the unused N capped with a Wago-2 |
| Ceiling light | none | looped through the fitting's terminals |
| Wall light | Device box (Deep box mid-chain) | its terminals |
| Appliance, socket ending | as a socket | |
| Appliance, hardwired | Connection box | its terminals |

The BOM buys one 60 mm coupled box per gang.

### 3.7 Circuits and protection

The tool proposes each Circuit's devices, Meter, MCB, Cross-section, 30 mA protection and phase. The user can change every one; each edit Locks only the field it changes. Research: [`docs/research/voltage-drop-protection.md`](research/voltage-drop-protection.md).

**Load model**

- Each device has a **Design load** (catalog default, overridable) and a **Continuous load** flag.
- Assessed Circuit load = Continuous loads + **Diversity factor** × the other devices' Design loads. Diversity factors are rule numbers: sockets 0.5, lights 1.0, dedicated 1.0.
- A Socket's Design load (200 W) counts once whatever its gangs; its Outlets are its gangs. Only Sockets have Outlets; lights and appliances count by load only.
- Limits: a sockets Circuit holds at most 6 Outlets; any Circuit at most A × 230 V × 0.8 (three times that for a 3-phase Circuit). The same sums feed splitting, the breaker check, phase balance, the main fuse check and voltage drop.
- 3-phase devices get 5-core cables and 3-pole protection; their per-phase current is P / (3 × 230 V).

**Splitting**

- A Circuit group is split over the Outlet limit (sockets) or the load limit (any Circuit). A fresh split walks the group's rooms in Feeder / Hub link order from the board and fills a Circuit until the next room will not fit; that room starts the next Circuit. A room over the limit on its own is split along its chain order, the only time a room is split.
- Split Circuits are named "Sockets – Bedrooms (1)", "(2)"…; a name the user typed is never changed; codes follow board order.
- **Sticky:** devices keep their Circuit while it is within its limits; only a Circuit that goes over splits again (it keeps its rooms from the board out while they fit). Circuits never merge by themselves, and an emptied proposed Circuit is dropped. A new device joins its room's Circuit (the last in chain order in a split room); a room new to the group joins the nearest Circuit with room left, else the group splits afresh. Lowering a group's breaker splits it again by the new limit. Re-optimize splits every group from scratch.
- **Locks hold through every split:** Locked devices stay and count toward their Circuit's limit; Circuits the user added are never filled by a split; a Locked Switched output's lights stay together; a Circuit with a Locked order is never split (going over raises "Locked order over its limit"). Dedicated Circuits are never split.

**MCB and Cross-section**

- Lights groups B10 on 1.5 mm², sockets groups B16 on 2.5 mm²; a Circuit the user added keeps its own.
- A dedicated appliance gets B16 at least, stepping to B20 and B25 (both on 4 mm²) as its assessed load needs. Above B25 no catalog cable fits: the proposal keeps B25 on 4 mm² and raises the red "No catalog cable for this load".
- The curve comes from the catalog device type (C for the AC unit), B otherwise. Poles follow the Circuit: 3 for a 3-phase device.

**Meters and phases**

- **Meters** (Project settings → Supply): the main Meter is always there; Night, H-tariff and Other are optional, each at most once. A new project's main Meter is 3 × 25 A; an added Meter starts at 1 × 16 A. All Meters are sections of the one main board, so cables still start there.
- A Circuit stays on the main Meter until the user moves it there, which Locks it. Removing a Meter moves its Circuits back to the main Meter.
- Each Meter has a main switch (40 A, 2P on 1-phase, 4P on 3-phase) and an SPD (type 1+2, 1+1 or 3+1), shown on the **Board strip** and counted in the BOM.
- **Phases** are assigned per 3-phase Meter: 3-phase Circuits on all three, then Locked phases, then the phases Circuits already have (sticky); the rest go largest assessed load first onto the least-loaded phase (ties L1, L2, L3, then Circuit id). On a 1-phase Meter every Circuit is on L1. "Rebalance phases" and Re-optimize redo every unlocked phase.

**30 mA protection** ("RCD groups | RCBO per circuit", a project choice in Project settings → Rules and on the Circuits page; default RCD groups)

- Every final Circuit goes under a 30 mA type A RCD (an **RCD group**), or with RCBO per circuit on, gets its own RCBO.
- The main Meter has at least 2 RCDs once it has 2 Circuits; every Meter with a Circuit has at least one; no RCD holds more than 6 Circuits (a rule number).
- Light Circuits never share an RCD with the socket Circuits of the same rooms, so one trip never leaves a room both dark and without power. Kitchen sockets and appliances fill by count and clash with nothing.
- Placing a Circuit, in board order: a light Circuit takes the first RCD it may join, every other the least-full one (ties: the lower number); when none may take it, a new RCD. RCDs are named "RCD 1"…, rated 40 A (editable per RCD, which Locks the group), 2P on a 1-phase Meter and 4P on a 3-phase one. An RCD group holds Circuits of one Meter only.
- Sticky like phases: a Circuit keeps its RCD; only a new or moved Circuit is placed. Re-optimize and "Re-propose RCD groups" drop every unlocked group and place every unlocked Circuit again.
- The user can move a Circuit to another RCD, a new RCD, an RCBO, or No RCD (Locked).

**Voltage drop** (MSZ HD 60364-5-52 Annex G, cos φ = 1, no reactance):

`Δu % = 100 · b · (0.0225 / S) · L · I_B / 230`

- b = 2 on a 1-phase Circuit, 1 on a 3-phase one; 0.0225 Ω·mm²/m is copper at service temperature; S is the Circuit's Cross-section.
- I_B is the assessed load current, not the breaker rating (per phase on a 3-phase Circuit).
- L is the route length from the board to the Circuit's farthest device along its own cables, plus the box slack at each box end and the board slack, without waste.
- The 1 % **Upstream drop** is added before the limit applies: 3 % for lights, 5 % for the rest. Unrouted ways are left out; with nothing routed the drop is unknown.

**Circuit edits:** move devices between Circuits (Locks them there), New circuit (a user Circuit, kept while empty and the only kind that can be deleted), rename, Back to suggestions (clears every device lock, every Locked protection field and RCD group lock; user Circuits stay), and the Locked wiring order (box order, chain order and split points; see the Circuits page).

**Circuits page** (main tab): one page for every Circuit and its protection.

- **Header:** the Circuit count, **Group by Board | Kind** (Board by default), the **RCD groups | RCBO per circuit** switch, a search ("Search room or device"), **Back to suggestions** with the number of locks (shown only while something is Locked), **New circuit**, and the board-level Warnings.
- **Board strip**, one per Meter: the Meter name and main fuse ("main fuse 3 × 25 A"), phase bars against the fuse, the main switch and SPD modules, then each RCD as a bracket of Circuit chips ("40 A 4P · 30 mA type A · n / 6"), an RCBO bracket and a red No RCD bracket when used, and the Meter's notes. A chip shows the Circuit's code and colour, a Warning mark, its MCB and phase · kW; dragging it onto another RCD, the RCBO bracket or another Meter moves the Circuit and Locks that choice.
- **Circuit cards**, in sections by Board (Meter → RCD, then RCBO and No RCD) or by Kind (Lights | Sockets | Appliances). A card shows its code, name, cable kind, number of boxes and devices; MCB, 30 mA and phase dropdowns with their lock state, and the Meter when it is not the main one; the assessed load, Outlets x / 6 (sockets), the routed length (or "not routed") and ΔU % (amber over its limit); its rooms with draggable device symbols (a padlock marks a Locked device); its Warnings with fixes and Show on plan. Dropping a device symbol on another card of the same kind moves it there and Locks it. In Board grouping a card's header drags onto another RCD, the RCBO bracket or a Meter.
- **Docked Inspector:** for a Circuit, its Warnings; Protection (Meter, 30 mA, Breaker, Cross-section, Phase, each with a padlock: a closed padlock shows a Locked value, an open one Locks the current value; Unlock all); Load (assessed load and current against the limit, Outlets, routed length to the farthest device, voltage drop with its limit and the formula with every number); Wiring (the order, proposed or Locked, as a tree of boxes and chains: box rows reorder by drag or Move up / down, devices by drag or Move earlier / later, Start a new chain here splits a chain at a socket; any of these Locks the order); Edit devices and name; and Switch links for a lights Circuit. For a Meter: its phases, main fuse, Circuit count, phase bars and its BOM parts (main switch, SPD, RCD ratings 25 / 40 / 63 A). For a box: its contents, Move up / down, and Remove box for a box the user placed (its devices go back to the proposed box).
- **Circuit edit dialog** (New circuit, or "…" on a card): name, what it feeds (Sockets or Lights, fixed once the Circuit exists), its devices as a checklist by room, Switch links for lights, and Delete circuit for a Circuit the user created.
- "Split circuit" is a Suggested fix, not a button.

### 3.8 Rule checks and Warnings

Wirepath reports rule violations as **Warnings** and never blocks a change. Every Warning is derived from the current plan alone: it goes only when the plan no longer breaks its rule, and the user cannot dismiss it. A Locked choice that breaks a rule is kept and raises its Warning. Save and open failures are not Warnings.

- **Severity:** a **Safety Warning** (red) is a plan that would be unsafe to build: breaker too big for the cable, missing 30 mA RCD, main fuse exceeded, IP rating too low, and no catalog cable for the load. Every other Warning is amber ("No main board" is an info note).
- **Suggested fixes:** a Warning offers at most two, each one Plan edit (one undo step) that Locks only the field it changes. Three fixes re-run a proposal instead: "Rebalance phases" Locks nothing, "Split circuit" unlocks that Circuit's devices and order, "Re-propose RCD groups" unlocks the groups.
- **Unverified rules:** a Warning from a `verify` rule the project has not confirmed carries an "Unverified" tag. Project settings → Rules lists those rules with Confirm (undoable), per project.
- **Rule numbers:** every number in the table below is a rule number, editable in Project settings → Rules (the default in grey; an override with a dot and Reset).

**Rule checks** (rule set "HU default", `packages/engine/src/defaults.ts`; checks in `packages/engine/src/rules/`)

| Warning | Fires when | Default numbers | Source (`verify`) | Suggested fixes |
| --- | --- | --- | --- | --- |
| Breaker too big for the cable (red) | A Circuit's Cross-section is under the minimum for its breaker | B10 ≥ 1.5 mm², B16 ≥ 2.5 mm², B20 and B25 ≥ 4 mm²; above B25 no cable fits | MSZ HD 60364-4-43 (yes) | "Use B10" (the largest rating the Cross-section allows), "Use 2.5 mm²" (the smallest Cross-section the breaker needs) |
| Voltage drop | A routed Circuit's drop plus the Upstream drop is over its limit | 3 % lights, 5 % other, 1 % upstream | MSZ HD 60364-5-52 Annex G (yes) | The next Cross-section up |
| Load over the breaker | Assessed load > A × 230 V × 0.8, dedicated Circuits included | 230 V, 0.8 | Wirepath (no) | "Split circuit" (when the Circuit has Locked devices or order to free) |
| Too many Outlets | A sockets Circuit has more Outlets than the limit (a 2-gang Socket counts 2) | 6 | Common practice (yes) | "Split circuit" |
| Locked order over its limit | A Circuit with a Locked order is over the Outlet or load limit (it is never split) | as above | as above | "Split circuit" (clears the Locked order and device locks) |
| No catalog cable for this load (red) | A dedicated Circuit's load needs more than B25 on 4 mm² | B25 | Wirepath | none |
| Main fuse exceeded (red) | A phase of a Meter carries more than its main fuse (assessed loads, no diversity between Circuits) | the Meter's fuse | Wirepath (no) | "Rebalance phases" when the rebalanced phases fit |
| Phase imbalance | Two phases of one 3-phase Meter differ by more than the limit | 4.6 kVA (20 A, German TAB rule) | VDE-AR-N 4100 (yes) | "Rebalance phases" (none when the Locked phases alone break it) |
| No 30 mA RCD (red) | A Circuit set to No RCD needs 30 mA: sockets up to 32 A, every light Circuit, any Circuit with a device in a bathroom | 32 A | MSZ HD 60364-4-41:2018, 411.3.3/411.3.4 (yes) | "Add to RCD n" (the least-full allowed group, else a new RCD); with RCBO per circuit on, also "Use RCBO" |
| Meter has no RCD | None of a Meter's Circuits has 30 mA protection | | | "Add to RCD n" |
| Only 1 RCD on the main Meter | The main Meter's Circuits (2 or more) are all under one RCD | | | "Re-propose RCD groups" |
| RCD n has too many Circuits | An RCD holds more than the limit | 6 | | "Re-propose RCD groups" |
| Lights and sockets of the same rooms share RCD n | A light Circuit and a socket Circuit of the same rooms are under one RCD | | | "Re-propose RCD groups" |
| IP rating too low (red) | A device's IP rating is below IP44 in an IP44 room type | IP44 in outdoor, bathroom, utility, laundry, garage, workshop, shed; IP20 elsewhere (list fixed in v1) | Common practice (yes) | "Set IP44" (the device's IP override) |

The three RCD group Warnings are off while RCBO per circuit is on.

**Other Warnings**

| Area | Warnings |
| --- | --- |
| Board | No main board (info), More than one main board |
| Switching | Light no switch controls; Switch gang controls no light; Switch on two Circuits (its switch cable carries an L of each) |
| Cables | Cable core overflow (names the cable kind); Cable has too few cores |
| Underlay | Check measurement off (more than 2 % off the typed length) |
| Walls and rooms | Unpaired Wall face stretch; *Room* is not enclosed |
| Openings | Opening straddles two Walls; Openings overlap; Opening taller than the room (sill + height above the ceiling) |
| Roof and attic | Roof has no eaves (a gable top Level with Wall faces and no Eave face); Roof too steep to draw (would rise more than 10 m above the cable plane; drawn cut off, the pitch is never changed); Attic area outside the building |
| Devices | Device outside any room (a ceiling or wall device whose Space is the Outdoor area); Device inside an Opening |
| Routing | No route found; Route through keep-out (fix "Delete Waypoint(s)"); Box in the attic (a box above its Level's ceiling); Waypoint has no cable (fix "Delete Waypoint") |

These have no Suggested fix unless one is named: no single Plan edit resolves them.

**Warnings list.** The top-bar **Warnings (n)** button on every tab is red with a shield when any Safety Warning exists, amber with any other Warning, plain otherwise. It opens the list in the right drawer: Safety Warnings first, then the other Warnings, then notes, one group per rule. Each row shows the text (with its Unverified tag), where it is (Level, Level attic, or Project) and its fixes. A row click closes the list and shows the objects: a Circuit Warning opens the Circuits page with the Circuit picked; any other goes to the Plan tab, the Warning's Level and mode, selects the objects, pans to them, and frames them in 3D when 3D is on. A Confirm rules banner opens Project settings → Rules while any Warning is Unverified. Circuit cards and the Circuits page Inspector also show their Circuit's Warnings with fixes.

### 3.9 Bill of materials

The BOM is computed from the plan's saved routes, never typed by hand and never saved. Cables with no route are left out of every total; a banner lists them with Show on plan. There are no estimated lengths. The BOM comes out the same when computed twice or from shuffled input.

**Cables.** One piece per cable (per hop in a chain; each parallel overflow cable is its own piece). Piece length = routed length + slack at each end + waste, rounded up to 0.1 m so a cut piece is never short. Defaults (Project settings → BOM): 20 cm slack at each box end (Room junction boxes and the boxes behind devices), 1 m at the board end, 10 % cable waste; a Device stub gets no extra slack. A type's total rounds up to whole metres with a ring hint from its sold length (`1 × 100 m ring + 6 m cut`). A Single cores type gets a row per Cross-section and colour. Each piece lists its Circuit, from → to, its Conductors with their colours, and the Segments it runs through.

**Segments and Conduit.** Every stretch of route where the same set of cables lies together is a numbered **Segment** (`#1`, `#2`…, unique in the project): lowest Level first, within a Level the attic first, then by first visit walking out from the board (Circuits in board order, each Circuit's cables from the board outwards). A Segment ends wherever a cable joins or leaves or the kind changes. Kinds: attic, Crossing, Drop, Wall zone, Device stub, Ceiling run. A row shows a place name, its length, its cables (`4 × 3×2.5 + 2 × 3×1.5`), its Conduit and fill. The numbers follow the geometry, so a re-route may renumber them.

- The suggested Conduit per Segment is the smallest catalog Conduit of its grade whose **Fill ratio** (cables' outer area over the Conduit's inner area) stays within the limit for its cable count: 53 % for one, 31 % for two, 40 % for three or more (a Single core counts as a round wire). Over the largest size: the fewest Conduits side by side, then the smallest size for that count ("2 × 40, fill 38 %"). Method: [`docs/reference/conduit-fill.md`](reference/conduit-fill.md).
- The grade follows the place: attic Segments, Crossings and Ceiling runs MÜ I (medium; Project settings → BOM may choose another duty), Drops, Wall zones and Device stubs MÜ II (light; or MÜ III). The grade is a label: there are no Conduit objects and no Conduit Warnings.
- The BOM leads with metres per diameter and grade, plus 10 % Conduit waste, sticks (`ceil(metres / stick length)`) and the Segment count. No bends or clamps in v1. The suggestion is advisory; the user decides on site.

**Boxes and devices.** Boxes by kind: Device and Deep boxes one 60 mm coupled box per gang, Connection and Room junction boxes one each (from the routed cables' wiring). **Frames** on rows of their own by positions (up to 5), with the inserts on their own rows: a plain socket or switch has a frame of its gangs; a socket-ending appliance (a dishwasher) a frame for its socket; a Horizontal Device group one frame for all its inserts; Vertical members whose boxes touch (exactly one box, 71 mm, apart) share one vertical frame. A wall light or hardwired appliance has no frame. Sockets by gang count; switches by kind (N-gang, two-way, pushbutton for every switch of an Impulse relay output); lights as "light outlet" (no fittings); IP44 (or better) devices on rows of their own. Devices count whether routed or not.

**Joints.** Wago connectors by size (2, 3, 5), counted from the Joints of the routed cables, with a Totals | Per box | Per Circuit view. Totals count both Wagos of a jumper-linked pair and no jumpers; the per-box view shows the jumper.

**Protection.** Per Meter, straight from the protection suggestion: main switch, SPD, RCDs by rating and poles, MCBs and RCBOs by curve, rating and poles, and Impulse relays.

**Drill points.** Per kind (ceiling, partition Wall, exterior Wall; no floor holes in v1) with the drill size: the outer Ø of the Conduit through the hole + 10 mm, one hole per Conduit laid side by side ("Ceiling, Ø 35 drill × 6").

**BOM tab.** One page that reads like the printout: a left rail "On this page" with each section's count; the header with **Export CSV** and **Print**; "From the current routes: N cables, M not routed. Lengths include slack and waste" with a link to Project settings → BOM; a totals row (cable, Conduit, boxes, Wagos, Drill points, Segments); the no-route banner; then the sections Cable, Conduit, Boxes and devices, Joints, Protection, Drill points, Segments. **Show on plan (2D + 3D)** on a Segment row opens the Plan tab on the Segment's Level (attic mode for attic runs and Crossings), turns Routes on, picks the run, and shows a **Back to BOM** pill that returns to the same scroll position and open row. Show on plan on an unrouted cable selects its box or far device.

**Export CSV.** A dialog with a preview of each file. One file (`bom.csv`: Section, Item, Spec, Qty, Unit, Note) or a zip of four (`bom.csv`, the cut list `pieces.csv`, `segments.csv`, `joints.csv`); comma with decimal point, or semicolon with decimal comma. Always UTF-8 with a byte order mark (so Excel on a Hungarian system opens it), CRLF line ends; a cell that starts with `=`, `+`, `-` or `@` gets an apostrophe so a spreadsheet keeps it as text.

**Print.** A full-screen A4 preview ("A4 · N pages") printed through the browser. Pages: the shopping list (with ☐), the parts, Joints per box (optional, off), the Segments table, a plan per Level with every Segment number (optional, on; attic runs, then runs in the rooms), and the cut list (optional, on). Every page has a footer with the project name, the date and "Page i of n".

### 3.10 Snapshots

- **Save:** the top-bar Snapshots popover, a name prefilled `v<next number>`, Save Snapshot. The app waits for a running route first. A Snapshot is a full copy of the plan in `snapshots/`, recording the Snapshot the Working state came from as its parent, so Snapshots form a tree and none is ever lost. Taking one is not an undo step. In a zip project it stays unsaved until downloaded.
- **List:** newest first, each with its name, "← *parent*" and date; the Snapshot the Working state came from is marked "working state from here" (", changed since" once edited).
- **Restore** (after a confirm) replaces the Working state and clears the undo history. The current work is first saved as a Snapshot "Before restoring *name*" when it differs from its last Snapshot. Counters never go back, so ids are never reused.
- Snapshots cannot be renamed or deleted in the app.

### 3.11 Project settings

One dialog (project menu → Project settings…; also from the BOM page, the Confirm rules banner and a Meter's Edit Meters) with four sections. Every change is one undo step.

| Section | Settings (defaults) |
| --- | --- |
| Supply | The Meters: Main (always; 3-phase, 25 A), and Night, H-tariff, Other (added at 1-phase, 16 A; removable, their Circuits go back to Main). Each: phases (1 or 3) and main fuse (whole amps) |
| Rules | The Unverified rules with Confirm / Undo; the rule numbers in groups Load and Outlets (diversity sockets 0.5, lights 1, dedicated 1; Outlets per Circuit 6; load margin 0.8), Voltage drop (lights 3 %, other 5 %, Upstream drop 1 %), Breaker and Cross-section (B10 1.5, B16 2.5, B20 4, B25 4 mm²), RCDs (Circuits per RCD 6, RCD rating 40 A, RCD groups \| RCBO per circuit), Phases (imbalance limit 4.6 kVA). Each shows "default" or the override with Reset |
| BOM | Box slack 200 mm, board slack 1000 mm, cable waste 10 %, Conduit waste 10 %, fill limits 53 / 31 / 40 %, Conduit in the attic (MÜ I; or MÜ II), Conduit in the walls (MÜ II; or MÜ I, MÜ III); each with a reset |
| Routing | Wall-zone default (vertical + upper zone); attic: Attic outside any area (Neutral), Allow Crossings of Avoid areas (on), and the attic weights; rooms: the room weights (see [Costs](#35-routing)); Reset to defaults. The Avoid-area weight is disabled while Crossings are off and the outside setting is Neutral |

The length unit is in the project menu (Units: mm, cm or m; default mm). Lengths are typed in the project unit; a bare number is read in it, and metric (`60cm`, `0.6m`) and imperial input (`40'`, `12'8"`, `3 1/2"`, `8in`) are converted to whole mm. There is no imperial display.

### 3.12 Keyboard shortcuts

The **?** button (or the `?` key) shows the shortcut sheet.

| Group | Keys |
| --- | --- |
| Floor tools | V Select, H Pan (or hold Space), C Calibrate, W Wall face (press again to switch pair / single), R Rectangle room, D Room divider, M Room, O Opening, E Device, B Box |
| Attic tools | V Select, H Pan, E Eave face, T Trunk area, A Avoid area, K Keep-out area |
| While drawing | Enter finishes, Backspace removes the last corner, `0–9 .` types a length or thickness, Alt turns snapping off, Shift frees the angle (attic areas), F flips the swing and G cycles the hinge (Opening), Tab or X switches the width / height field (Rectangle room), Esc cancels |
| Everywhere | Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Delete or Backspace deletes the selection, PageUp / PageDown step through the Levels (the attic is the step above the top Level), 0 fits the plan, + or = zooms in, − zooms out, Ctrl/Cmd+S saves (zip: download; folder: write now), ? the sheet |
| Modifiers | Shift-click adds Openings or devices of the same type to the selection; Alt-drag on a run moves only the cable under the pointer; Alt-drag on a Device group member pulls it out; Alt while placing a device places it apart from a group |

Keys are ignored while typing in a field (Ctrl/Cmd+S excepted). Esc first cancels a drag or a route pick, then disarms the tool, then clears the selection. Delete removes a picked Waypoint, or the selected Openings, devices, Wall faces, Room dividers and attic areas (or one picked area corner while 3 remain); rooms and Walls are not deleted with Delete.

## 4. Known limitations and gaps

Each item was checked in the code on `main`.

**Settings and data with no UI**

- **No catalog editor.** The catalog (device, Opening, cable and Conduit types) is fixed in the UI; the engine's `setCatalog` edit is not called by the app. A 4-core cable type, a new appliance or another Conduit size can only be added by editing `plan.json`. A catalog editor is under [Considered, not planned now](#considered-not-planned-now).
- **No Circuit group editor.** The Circuit group table (which room types share a Circuit, each group's breaker and Cross-section) cannot be changed in the UI; the engine's `setCircuitGroupBreaker` edit is not called by the app.
- **Neutral at switch** and **no-mixing of Cross-sections** have no UI; both stay on.
- The project defaults (ceiling height 2700 mm, wall thickness 100 mm) have no UI. The ceiling height seeds the first Level; Levels and Walls are edited one by one.
- **Impulse relays** are modelled in the engine (cores, Joints, BOM) but no UI sets a Switched output to impulse relay.
- The rule set's `spareModulesPercent`, `conduitMaxFillPercent…` and `rcd-30ma.outdoorMaxMa` numbers are not read; the BOM's fill limits come from the BOM settings. The board documents of Milestone 8 will read `spareModulesPercent`.

**Results on untouched houses**

- **Main fuse exceeded on the default Meter.** A new project's main Meter is 3 × 25 A and the main fuse check adds the assessed loads of all Circuits with no diversity between them. The untouched sample house, fp-02 and fp-03 raise a red "Main fuse exceeded" (L1 25.7 A: a 7.2 kW cooktop on all phases plus a 3.5 kW oven on one); NBY raises it at 27.7 A. Open decision: keep 3 × 25 A, default to 3 × 32 A, or add a diversity factor for the main fuse check ("Main fuse from demand" is under [Considered, not planned now](#considered-not-planned-now)).
- **IP Warnings in wet rooms.** The catalog's socket, switch, ceiling light and main board are IP20, so every one placed in an IP44 room type (bathroom, laundry, garage, outdoor…) raises a red "IP rating too low" until "Set IP44" is applied.
- The proposal itself can break a rule: untouched fp-03 raises "Cable core overflow" on a Hub link (9 cores, laid as 2 parallel cables) and a 3.08 % voltage drop on a light Circuit.

**Wiring**

- **Switch on two Circuits:** the switch cable gets an L of the second Circuit, but that L reaches the switch's Room junction box only along the second Circuit's own Feeder and Hub links. When that Circuit's boxes do not pass the switch box, no cable carries it there; the Warning fires, but the cores and the BOM miss that conductor.
- Star wiring of lights and switch-to-switch travelers are not offered.

**BOM and print**

- On the printed plan pages, Segment labels can overlap where Segments are short and close together; there is no collision avoidance (the fix is under [Polish](#polish)).
- No bends, clamps, fittings or light fixtures are counted.

**Other**

- The UI is English only; dates print as en-GB (a Hungarian UI is under [Considered, not planned now](#considered-not-planned-now)).
- The IP rating list in the device Inspector (IP20, 22, 23, 40, 43, 44, 54, 55, 64, 65, 66) and the IP44 room type list of the rule are fixed.
- Snapshots cannot be renamed or deleted. The restore confirm always says the current work is kept as "Before restoring *name*", but that Snapshot is written only when the work differs from its last Snapshot.
- With the Attic areas switch off, the Routes layer in Floor mode still tints the attic areas.
- The roof is one gable along the top Level's long axis, or flat: L-, T- and U-shaped outlines, wings and hips are drawn wrong (Milestone 10).
- Devices cannot be placed in the attic; Attic mode hides devices, and the attic only carries cables passing through (Milestone 10).
- View switches last only for the browser session and cannot be saved as views (Milestone 6).
- Wall joins are closed only by the Wall face tool's pair mode and by corner drags; single-face drawing and Rectangle room do not join separately drawn Walls.
- The Eave face tool accepts any face of the top Level, inner faces included.
- Add switch is offered only on the Circuits page, not in the Plan's device Inspector.
- Edits that reshape faces (rescaling a Level, a face shortened past its devices) move Device group members like any device and may leave them off their slots; the group still holds them.
- A recovery copy is kept per opening of a project: reopening the same zip later makes a new copy, and an old one stays listed until it is discarded.
- With "Attic outside any area" set to Keep-out and no Trunk or Avoid area drawn, every attic cable gets "No route found".
- Bathroom zones (MSZ HD 60364-7-701), bundle derating and terminal capacity are not checked (the first two are under [Considered, not planned now](#considered-not-planned-now)).

## 5. Roadmap

Each milestone ends with something the user can use on their own house. Milestones 1–5 are built (see [Release history](#6-release-history)). v1 is complete after Milestone 8 and the test on the user's own house. Each remaining milestone starts with a fresh map of its own decisions; what is written here is its scope, not its design. Every new number from a standard goes into the rule set as `verify` data, as the existing rules do.

### Milestone 6: Light suggestion

- **Views** (first): one model for what the stage shows and how — every layer (Walls, rooms, devices, routes by kind, attic areas, roof, Warnings, and the heatmaps and data cables still to come) with its visibility and style in 2D and 3D. Built-in views pre-apply these settings, the user can save their own views under a name, and views are stored in the project and picked in one click. It replaces today's one-off switches (Routes, Roof, Attic areas, Show Levels up to), which last only for the browser session.
- **Light suggestion:** where to put lights, worked out from the house's orientation (where north is), daylight through the window Openings, and typical daytime light levels per room, shown as a heatmap view. Deterministic, like the rest of the tool.
- **Fittings per room:** the lumen method, N = E × A / (F × UF × MF), gives how many fittings a room needs, from a target illuminance (lux) per **Room type** (rule set data, `verify`).
- **Place as grid, row or perimeter:** one action puts that many ceiling lights on the room guides, including an even N × M grid. Photometric design (DIALux, Relux) stays outside Wirepath.

### Milestone 7: Wi-Fi and Ethernet

- **Wi-Fi:** router placement from signal strength, shown as a heatmap view.
- **Ethernet:** data cables routed alongside the electric cables, as a second cable family in the router (a data cable kind beside **Sheathed cable** and **Single cores**), and RJ45 sockets placed next to wall sockets.
- **Other low-voltage kinds**, as generic cable kinds: coax (SAT), bus (KNX), alarm, doorbell and speaker cables.
- **Empty conduits** (no conductors) from a media box or the main board to each room, to the roof (PV, SAT) and to the parking spot (EV charger).
- **Segregation:** a rule that checks power and data cables where they share **Segments** (`verify`).

Milestones 1–5 decide nothing that blocks a second cable family in the router.

### Milestone 8: On site

The toolkit for the test on the user's own house, and part of v1: everything needed during rough-in and handover, printed or on a laptop or tablet at the site, offline.

- **Wall elevations and site sheets:** each room face unfolded as an elevation: its Openings, wall devices and **Device groups** with their height and distance from the corner, the Wall-zone runs and **Device stubs** on it as chase lines with their lengths, and its **Drill points**. One A4 sheet per wall or per room in the print, and a read-only elevation view from the room's Inspector. The BOM gains chase metres per wall and in total, as a labour estimate. Derived only; nothing new is saved.
- **Board documents and labels**, printable per **Meter**: a single-line diagram (main switch, SPD, RCDs, MCBs and RCBOs, each with its **Circuit** code, name, cable type, **Cross-section** and phase); a circuit directory for the board door; label strips at module width; a module count with the rule set's `spareModulesPercent` (20 %) as spare, and an enclosure suggestion; and label sheets for every cable piece end ("S3 · Bedroom 2 → Socket 3 · #12"). The drag-and-drop DIN rail layout stays out.
- **Junction box cap labels:** a readable label per box, to print or copy by hand onto the inside of its cap: what comes in (the Feeder or Hub link, with its Circuit code and breaker) and what goes out (Hub links, chains to sockets and lights, switch cables with their Switched outputs), and the Joints by role with their Wago size and core colours. Device and deep boxes get a short version.
- **Hosted app with offline install:** a static build on GitHub Pages for each release tag, with a web app manifest and a service worker, so a plan opens on site with no developer setup and no network. Still no server: the project stays in its folder or zip.
- **Initial verification sheet** (MSZ HD 60364-6): per Circuit, the expected R1 + R2 from the routed length and Cross-section, the maximum Zs for the MCB's curve and rating, the 30 mA RCD trip-time limits and the insulation minimum (`verify`), with blank columns for the measurements. The measured values can be typed in, shown as pass or fail, and saved in the plan. The sheet does not replace the authorised inspector, and says so.

### Test of v1 on the user's own house

After Milestone 8, the user plans and wires their own house (the acceptance house NBY) end to end with v1, with the Milestone 8 sheets on site. What that turns up becomes a new milestone. Nothing earlier waits for it.

### Milestone 9: The plot and after the build

After v1. Wirepath grows past the house walls and past the build.

- **Outdoor trenches, outbuildings and the Supply cable:** trenches drawn as polylines in the **Outdoor area** from an exterior Wall exit, with a depth; underground cable (NYY-J) routed to outdoor devices and outbuildings; an outbuilding's board fed as a **Dedicated circuit** (sub-boards stay out); a Meter position at the plot boundary, with the **Supply cable** sized by main fuse and voltage drop in place of the fixed **Upstream drop**. The BOM gains trench metres, underground cable, protective conduit and warning tape.
- **Site mode:** a rough-in checklist per room (boxes set, chases cut, cables pulled and labelled, **Joints** made), saved in the plan; photos of open walls stored in the project folder and pinned to a **Wall face**, shown on the plan and in 3D; and a cable finder: click a point on a wall and see the cables within 30 cm, with their distance and height. This is a slice of as-built records.
- **DXF import and export:** ASCII DXF lines from chosen layers imported as Wall faces at true scale (no calibration, no detection); the plan exported as DXF R12 with layers for Walls, Openings, devices (as symbol blocks), routes and Segment numbers.

### Milestone 10: Roof and attic

Later, after Milestone 9.

- **Roof structure for any house outline:** today a top Level gets one gable along its long axis or a flat roof, which is right for simple layouts; L-, T- and U-shaped houses, wings, hip ends and different eave heights throw it off. Roof planes per wing with hips, valleys and several ridges, a roof shape per wing (gable, hip, flat, mono-pitch), with Headroom, the attic cable plane and the 3D view kept in step.
- **Devices and routes inside the attic:** the attic as a space of its own: attic lights, sockets on the attic floor or a knee wall, and equipment placed there, with their cables routed inside the attic and Room junction boxes in the attic where needed, only where Headroom lets them be reached.

### Automatic wall detection

After Milestone 10. Wall faces and room suggestions detected from clean CAD or PDF plan images by deterministic image processing, so the user corrects a proposal instead of tracing every face.

### Polish

No milestone number; these run at any time.

- **Recent projects:** the start screen offers the last 5 folder projects, not only the last one.
- **Duplicate and copy / paste devices**, along the face and across rooms and Levels.
- **Measure tool:** point to point with the Wall face snaps; saves nothing.
- **Export the plan** as SVG or PNG.
- **Print:** Segment labels on the plan pages no longer overlap where Segments are short and close together.
- **Release workflow** (project tooling): one command (`/release`) or a release ticket runs the whole test suite, updates a CHANGELOG (Keep a Changelog, created and backfilled for v0.3.0, v0.5.0 and v0.5.1), the README, this spec, a contributing guide and a user guide (both created on the first run), then bumps the version, tags vX.Y.Z and publishes the GitHub Release from the CHANGELOG section.

### Not planned for v1

- A drag-and-drop DIN rail layout of the board (module positions on rails). Board documents come in Milestone 8.
- Sub-boards. The Supply cable, outdoor trenches and underground cable come after v1, in Milestone 9.
- Floor and slab routes.
- Switch-to-switch travelers and star wiring of lights.
- 100 mA RCDs (the `rcd-30ma` rule's `outdoorMaxMa` number is unused).
- Corrugated conduit; bends and clamps in the BOM.
- Terminal capacity checks and a pure DIN 18015 rule set.
- Renovation of existing installations; real product catalogs and article numbers; several users, accounts and cloud hosting.

### Considered, not planned now

- Main fuse from demand: each Meter's main fuse sized with diversity between Circuits, with the Hungarian connection fee per extra amp.
- Bathroom zones (MSZ HD 60364-7-701): bath, shower and basin drawn, zones 0, 1 and 2 shaded, devices in them checked.
- Bundle derating: each Segment's bundle checked against grouping and insulation factors.
- Catalog editor and a wider catalog: add and edit types in Project settings; EV charger, heat pump, PV inverter; an RCD type (A, F, B).
- Equipment level check (DIN 18015-2): sockets, light points and data points per room against levels 1–3.
- Cost estimate: user-entered unit prices on the BOM rows, with totals.
- Snapshot compare: BOM, Route summary and Warning differences between two Snapshots.
- Hungarian UI and printouts.

## 6. Release history

All releases so far are pre-releases on GitHub. **v0.3.0** (2026-11-30, "3D view") was the first published release: Milestone 1 (engine core: data model, JSON schema, project folder with Snapshots), Milestone 2 (2D editor: calibration, Wall face tracing and pairing, rooms, Room dividers, Openings, Levels and roof, Headroom, devices, attic areas, Warnings, save, open and Snapshots) and Milestone 3 (a view-only 3D view, editable Floor thickness, Alignment points, schema version 3). **v0.5.0** (2026-12-10, "Wiring, BOM and circuits") brought Milestone 4 (routing: cable topology, the two-stage router in a Web Worker, incremental re-route, Re-optimize, the Route summary, routes in 2D and 3D, Waypoints and box drags, the Plan | Circuits layout with the Inspector drawer and bottom drawer), which had no release of its own, and Milestone 5 (cable types, Conductors and Joints, the BOM tab with CSV and print, circuit splitting, Meters, phases, voltage drop, RCD groups, the rule checks and Warnings list, the Circuits page, one Project settings dialog), with the app rebuilt on shadcn/ui in light and dark. **v0.5.1** (2026-12-12, "Device groups, switch links on the plan and safer saving") is the first round of fixes from planning the user's own house with v0.5.0: Device groups, switch links edited on the plan, the roof proposed from the walls, the attic areas switch, the two attic routing settings, the IP rating list, devices over Openings, route highlight, save to folder and the recovery copy.

## Sources

Research and reference notes whose facts the shipped code uses:

| Note | What the code takes from it |
| --- | --- |
| [`docs/reference/conduit-fill.md`](reference/conduit-fill.md) | The Fill ratio method and the 53 / 31 / 40 % limits |
| [`docs/reference/room-types.md`](reference/room-types.md) | Room type ids, labels, suggested names and minimum IP ratings |
| [`docs/research/hu-cable-types.md`](research/hu-cable-types.md) | MBCu (NYM-J) and MCu (H07V-U) types, outer diameters, HD 308 core colours, no 4-core |
| [`docs/research/mu-conduit-sizes.md`](research/mu-conduit-sizes.md) | MÜ I / II / III grades, sizes, inner and outer diameters, stick lengths |
| [`docs/research/voltage-drop-protection.md`](research/voltage-drop-protection.md) | The voltage drop formula and limits, the 30 mA rule, RCD grouping practice, phase balance |
