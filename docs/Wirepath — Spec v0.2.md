# Wirepath — Spec v0.2

Home electrical planner · Nov 29, 2026 · supersedes v0.1

Terms in **bold** are defined in [`CONTEXT.md`](../CONTEXT.md). Architectural decisions are in [`docs/adr/`](adr/).

## Goal and scope

Wirepath turns a floorplan and a device layout into a complete house wiring plan, with real 3D cable routes, attic routes steered by the user's Trunk areas and an exact bill of materials. Other tools draw straight lines from switch to light. Wirepath routes each cable through walls, ceilings and the attic, the way it is really installed, and bundles cables into shared runs inside the user's **Trunk areas**.

**User:** one homeowner with strong electrical knowledge, who plans everything from the main board to every end point.

**In scope (v1):**

- Floorplan: trace **Wall faces** over a calibrated image, or draw from scratch. Rooms with a **Room type**, **Room dividers**, doors, windows, floor-to-ceiling height, the attic with a simple roof, and one implicit **Outdoor area** per Level. Every floorplan starts as bare walls with no existing cabling.
- Devices: board, **Sockets**, switches, lights, junction boxes, appliances. Generic catalog.
- Automatic circuit proposal, RCD groups, 1-phase or 3-phase supply, DIN rail layout proposal.
- Conductor-level wiring model with real 3D routes.
- Attic routes bundled along user-drawn **Trunk areas**, with a conduit size suggestion per segment.
- Rule checks with **Warnings** and **Suggested fixes**, based on Hungarian practice and DIN 18015-3 installation zones.
- Bill of materials: cable meters per type, boxes, Wago connectors, conduits, cable lists per route segment.
- **Snapshots**: save, restore and branch from any saved state of the plan.

**Out of scope (v1):**

- AI inside the tool. The tool is deterministic.
- Automatic wall detection from the image (planned for v1.1).
- **Supply cable** (meter → board), sub-boards.
- Floor and slab routes.
- Derating for bundled cables (decided on site).
- Real product catalogs and article numbers.
- Existing installations and as-built records.
- Multi-user use, cloud hosting.

## Architecture and stack

A pure browser app in TypeScript, with no server. It runs locally and stores each project as a folder.

| Part | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript everywhere | One language for UI, engine and tests |
| UI | React 19 (below 19.4 for react-three-fiber), Vite, static SPA in `packages/app`; state in Zustand, undo history as pure functions | Runs from `localhost` or a static https host (File System Access needs a secure context); agents write it reliably |
| 2D editor | Plain SVG rendered by React; view matrix, snapping and pairing in pure TS | Floorplan drawing and tracing; a canvas layer or react-konva only if SVG is too slow |
| 3D view | three.js via react-three-fiber + drei | The 3D view is the core; mature drag, pivot and transparency support |
| Engine | Separate TS package with no UI code | Routing, rules and BOM testable and usable from a CLI later |
| Heavy work | Web Worker, from Milestone 4 (routing); the engine runs on the main thread until then | Routing does not block the UI; the pure engine API makes the move a wrapper |
| Storage | Project folder: `plan.json` + `snapshots/` ([ADR-0002](adr/0002-project-folder-snapshot-tree.md)) | Diffable, works with git, easy backup |
| File access | File System Access API (folder) on Chromium; zip upload/download (fflate) on other browsers. Both adapters live in the app | Open and save directly on disk |
| Styling | `tokens.css` (shared with the prototypes) plus CSS Modules | One set of design tokens; no CSS framework |
| Testing | Vitest (engine, pure app modules), Testing Library in jsdom (components), Playwright on Chromium (acceptance tests) | Most logic is tested without a browser |
| Language of UI | Typed message catalogs (`messages/en.ts`) with a `t(key)` helper; HU and EN planned, v1 ships EN only | A missing key fails typecheck; room type labels, BOM and messages follow the UI language |
| License | GPL-3.0 | Changes stay open |

No database. If search across many projects is ever needed, use SQLite or IndexedDB first.

**Engine rule:** routing, cable sizing, rule checks, conduit suggestion and the BOM are pure functions: same input, same output. Each has unit tests with fixed sample projects.

## Data model

The model works at conductor level: every L, N, PE, `Ls` and `Lp` conductor and every **Joint** is an object. All IDs are stable strings, so the JSON diffs stay readable.

| Entity | Key fields | Notes |
| --- | --- | --- |
| Project | schemaVersion, supply (phases, main fuse A), defaults, preferences, ruleSet | Defaults: wall zones, slack, waste, cost weights, upstream drop. Preferences: neutral-at-switch, no-mixing of cross-sections, length unit (mm, cm or m; default mm). Lengths are stored in mm; the unit only sets display and how a bare typed number is read (`600`, `60cm`, `0.6m` are all 600 mm in a mm project). Imperial is accepted as input anywhere a length is typed (`40'`, `12'8"`, `9'-0"`, `3 1/2"`, `8in`) and is converted to rounded whole mm; there is no imperial display or project unit ([Prototype: Full 2D editor](https://github.com/hawle/Wirepath/issues/39)) |
| Snapshot | id, name, parentId, createdAt, plan | Full read-only copy of the plan |
| Level | name, elevation, height (floor to ceiling), roof (kind gable or flat, pitch, knee wall height, eave Wall face ids), attic cable plane height | **Floor thickness** is derived, not stored: Level elevation − (Level below's elevation + its ceiling height); the top Level's **Attic floor thickness** is cable plane − ceiling height. Editing one moves the Level and everything above it (or the cable plane). The attic belongs to the top Level, no separate attic Level. Roof is visual only: 3D view and headroom shading; the cable plane is measured from the Level's floor ([Levels, roof and headroom](https://github.com/hawle/Wirepath/issues/25)). Removing a Level removes everything on it (its Spaces, Outdoor Space included, Underlay, Wall faces, Room dividers, Attic areas, and the Openings, devices, Walls, Boxes and cable runs that hang off them) and takes the removed devices out of their Circuits; it is one undoable edit |
| Underlay | levelId, image, calibration (two points + real length), check measurement, placement (offset in plan mm), opacity, optional **Alignment point** (a pixel on the image; schema version 3) | Traced plan image, one per level; the plan origin is independent of calibration ([Underlay calibration](https://github.com/hawle/Wirepath/issues/23)) |
| Space | polygon (outline plus holes; none for outdoor), levelId, kind (room, attic, outdoor), roomType, name, wallZoneMode | Name suggested from room type, numbered when repeated; the numbers are per-type counters in the plan's `counters` (`room-name:<roomType>`), so they are never reused. The loop uses only inner Wall faces: a face is inner when a side of it other than its Wall partner's faces an enclosed region; the outer faces of the outer Walls face the Outdoor area and the band, so a gap in the inner faces stays open. The polygon is re-traced from its Wall faces and Room dividers inside every edit ([Rooms from Wall faces](https://github.com/hawle/Wirepath/issues/27)). A room cut into several loops keeps the largest part with its id, type and name. When a Room divider cut it, each other part becomes a new room of the same type, named with the type's next number ("Kitchen 2"), and the devices in it move there; before the divider is made, the editor asks which part keeps the room's id, name, type and devices (the larger part is preselected, both parts are highlighted on the plan, Enter accepts, Cancel or Esc reverts the divider), and the part not picked, the larger one if the user picks another, becomes the new room; when Wall faces cut it, the other parts stay empty regions for the Room tool or a Rectangle room. Rooms whose loops become one keep their outlines (Room not enclosed) until the user confirms the merge and picks the room to keep; cancelling reverts the whole edit. When the loop no longer closes, the room keeps its last outline (with any corner the edit moved, such as a dragged corner, moved along) and raises "Room not enclosed". A drag's previews skip the re-trace; the committed edit does it. Each Level has exactly one `outdoor` Space (room type `outdoor`, name editable), created with the Level, never deleted, with no polygon: everything outside the outer Wall faces ([Outdoor areas in 2D](https://github.com/hawle/Wirepath/issues/37)) |
| AtticArea | polygon, kind (trunk, keep-out, avoid) | **Trunk area**, **Keep-out area**, **Avoid area** |
| WallFace | a, b (one straight segment), levelId | Drawn by the user; a drawn polyline makes one face per segment ([Wall face tracing](https://github.com/hawle/Wirepath/issues/26)) |
| Wall | faceIds (1 or 2), span along each face, thickness (measured, or project default when unpaired), height, material | Derived: parallel faces 5–70 cm apart, one Wall per overlapping stretch; a face may be in several Walls |
| RoomDivider | polyline, levelId | No wall, no cables. Both ends lie on a Wall face or another Room divider |
| Opening | wallFaceId, type, kind (door or window), offset, width, height, sill, hinge (left, right, none), swing (toward the face's side or the partner's; only when hinged) | Blocks routes and drill points; references the drawn Wall face, not the recomputed Wall, and cuts through the Wall band onto the partner face. Catalog Opening type supplies width, height, sill, hinge and swing; all overridable. Touching Openings count as one span; a double door or window is two singles ([Openings on Wall faces](https://github.com/hawle/Wirepath/issues/35)) |
| Device | type, mount (wall, ceiling, exterior wall), wall and exterior-wall: wallFaceId, offset, height above floor; ceiling: x, y; spaceId (derived), gangs, designLoad, continuous, ipRating, dedicated, direct, ending | Catalog type supplies defaults; all overridable. Mount follows from the click; a wall device moves with its face; a ceiling device sits at the Level's ceiling (or the attic cable plane in Attic mode) ([Device placement in 2D](https://github.com/hawle/Wirepath/issues/28)) |
| Box | type (device, deep, room junction), position, spaceId, crossSection, pinned | Deep box when it holds Wagos |
| CircuitGroup | name, kind (lights or sockets), roomTypes, breaker, crossSection | Project table; produces one or more circuits |
| Circuit | id, groupId, breaker (type, A, poles), rcdGroup, phase, devices, pinnedDevices, starWiring | Proposed, editable |
| SwitchedOutput | id, circuitId, lights, switches, mode (travelers or impulse relay) | |
| Cable | type (e.g. NYM-J 3×2.5), cores (derived), from, to, circuitId, kind (feeder, hub link, chain hop, switch cable, direct), route | Core count derived, never entered |
| Conductor | cableId, role (L, N, PE, Ls, Lp, traveler), csa mm² | One per core |
| Joint | location (box or device terminal), conductors, connector (Wago 2-, 3-, 5-way or terminal) | Counted in the BOM |
| Route | ordered list of segments, waypoints | Owned by one cable; a cable with no path has no Route (Warning "No route found") |
| Segment | path (3D polyline, integer mm), kind (attic, drop, wall zone, device stub) | Each cable stores its own path; where paths coincide they give the cable lists and conduit suggestions. **Drill points** and Crossings are derived from the paths, never saved. There are no Trunk or Crossing objects ([Routing data model](https://github.com/hawle/Wirepath/issues/157)) |
| Warning | ruleId, severity, objectIds, params, message, suggestedFix | Never blocks a change. `params` are the values the UI's message catalog fills into the text for `ruleId`; `message` is the English fallback |

## Floorplan editor workflow

1. Upload a plan image, or start empty.
2. Calibrate: drag two points onto a known edge (a loupe shows the pixels under the pointer) and type the real length; on the first calibration point A lands on the plan origin, which never moves afterwards. A second measurement (the check measurement) verifies it; more than 2% off raises a Warning, and its row opens Calibrate. Recalibrating a Level that has been traced asks "Scale plan with image" (the positions of everything on that Level scale about the origin, heights never) or "Keep plan, move image" (only the Underlay changes). The image is locked while tracing; opacity, Move image, Replace and Remove are in the inspector. An image loaded on a Level with no Underlay stays in memory, uncalibrated, until its first calibration stores the file.
3. Trace **Wall faces** (inner and outer lines). The tool pairs parallel faces 5–70 cm apart into a **Wall** and measures its thickness (e.g. 60 cm exterior, 12 / 20 / 35 cm partitions). A stretch of face with no partner raises a warning and uses the project default thickness until fixed, unless it lies inside another Wall (corners, T-junctions): it crosses the strip between that Wall's two faces, at most 70 cm past the end of its band. A pair is a Wall only where each face is the other's nearest candidate. An unpaired stretch is stored as a Wall of one face, whose ID adds its span. The Wall face tool draws single faces or a face with its partner. Its corners snap to endpoints, faces and their extensions, 0/45/90° from the last corner and alignment with other corners; the face under the cursor wins over an endpoint that is not on it (such as the end of the other face of a thin Wall). Over an **Underlay**, the image says where a corner on a face or on the 0/45/90° line goes along it: there a Wall's extension or a line through its corner pulls the corner only when that Wall's end or corner is within 70 cm (the same or the next Wall), not from across the house, and an endpoint and a crossing of lines are equals (the nearer wins).
4. Move, delete and add face lines; add a room as a rectangle of 4 inner faces. Dragging a corner moves only that point: it sticks to the line of a face that meets there, then breaks free past a tolerance. Dragging a face's midpoint moves the face straight across, never along. The inspector edits a face's length and direction and a Wall's thickness; a typed thickness keeps the selected face (or, for a Wall, the face chosen to stay in place) and puts its partner parallel at that distance. Joined faces, T-junction ends and room corners follow every edit, with one exception: when a corner drag, a face move or a typed length shortens a face, a T-junction end that falls past the face's new end stays where it is (ends never pile onto one point); its room then raises "Room not enclosed" until a Room divider or moving the partition closes it. A face made shorter pulls its Openings and wall devices back onto it, with a one-time note in the status bar.
5. Click inside a closed loop of inner faces to make a room; pick its room type, and the name is suggested. Draw **Room dividers** (face to face, any number of corners) for open-plan splits.
6. Add doors and windows with the Opening tool: click a Wall face to place the catalog width, or drag along it to set the width. Width, height, sill, hinge side and swing come from catalog defaults and can be overridden.
7. Place devices with the Device tool, picking a catalog type in the inspector (grouped by kind): a click inside a room puts a ceiling device at the Level's ceiling, a click on an inner Wall face hangs a wall device there, and a click on an outer face an exterior-wall device (in the Level's Outdoor area, facing away from the building), at the catalog's default height. The cursor snaps to the nearest face within about 30 cm and shows the offset to both ends of it. A wall device stores its face, offset and height, so it slides along the face and moves with it; a ceiling device moves freely, snapping to the room centre and in line with other devices. A mount the type does not allow, a click outside the building that is not on an outer face, a second main board, or a spot inside an Opening (height counted: below a sill is fine), is refused with a status-bar hint. A device's Space is derived inside every edit; one outside every room belongs to the Outdoor area and raises "Device outside any room", and an Opening placed over a device raises "Device inside an Opening". The inspector shows catalog values in grey; an override of gangs, design load, continuous, IP rating, dedicated, direct or ending is marked with a dot and a Reset. A project has exactly one main board: its catalog entry greys out once it is placed, and the "no main board" note arms the Device tool with it. Shift-click adds devices of the same type, and the inspector edits them all as one undo step.
   Outside the building is the Level's **Outdoor area**: hatched once the building outline closes, selectable to rename it and list its devices, never drawn.

Per level: floor-to-ceiling height. Attic (top Level only): roof kind, pitch, knee wall height, and the **Eave faces** clicked on the outer Wall faces; the 2D editor shades **Headroom** (< 0.5 m, 0.5–1.2 m, > 1.2 m) in Attic mode to help draw trunk areas. A roof that would rise more than 10 m above the attic cable plane (a typo in the pitch) is drawn cut off at 10 m and raises the Warning "Roof too steep to draw" on the top Level (rule 12); the pitch itself is never changed.

Drill point cost scales with wall thickness.

## Wiring model

The house uses the room-hub model ([ADR-0001](adr/0001-room-hub-wiring.md)).

**Distribution**

- **Feeder:** one cable per **Circuit** from the board to the first **Room junction box** it serves, through the attic, preferring **Trunk areas**.
- **Hub link:** continues a circuit from one room junction box to the next, through the attic or through a partition wall.
- **Direct connection:** a cable from the board straight to one device, with no room junction box. Every direct connection is a **Dedicated circuit**.
- **Circuit groups** follow room type and/or cross-section, e.g. lighting circuits "Kitchen/Dining", "Living/Bath", "Bedrooms 1–3", "Outdoor", "Other (Garage, Shed)".

**Room junction boxes**

- One per cross-section used in the room (no-mixing preference on, default), or one per room (off).
- One box may hold joints of several circuits of the same cross-section.
- The tool proposes the position (upper horizontal wall zone, e.g. above the door). Dragging the box pins it.

**Sockets**

- **Socket chains** start at the room junction box. A circuit may have several chains; a chain may cross into an adjacent room (e.g. back-to-back sockets).
- Mid-chain socket: Wago joints connect the incoming cable, the outgoing cable and a short lead to the socket, in a deep box. Last socket: straight on its terminals.

**Lights and switches**

- Lights on one **Switched output** form a **Light chain**, looped through the fittings' terminals in the attic. Star wiring is a per-circuit preference.
- **Switch cable:** L, PE and one **Switched line** per gang, plus N when neutral-at-switch is on (default on). PE is always included.
- Two-way and intermediate switching: **Travelers** joined in the room junction box; every switch has its own switch cable to the box. Switch-to-switch travelers are not in v1.
- **Impulse relay** (per switched output, alternative): the relay sits on the DIN rail. The feeder carries one extra `Ls` and one **Pushbutton line** per relay. When the cores exceed the largest catalog cable (default NYM-J 7×1.5), the tool adds a second parallel feeder and warns.

**Joints** are only in room junction boxes, deep device boxes, and device terminals. Never in the attic.

## Routing model

Routing runs in two stages on a 3D graph. Each stage obeys hard constraints and minimizes a weighted cost.

**Stages**

1. **Attic level:** board → room junction boxes (feeders), between boxes (hub links), and board → direct connections. Searches the whole attic floor.
2. **Room level:** room junction box → devices, through **Wall zones**, **Device stubs** and, when it pays off, the attic.

**Attic areas (drawn by the user)**

| Area | Effect | Example |
| --- | --- | --- |
| **Trunk area** | Preferred: lower edge cost | Along the eaves, near the walls |
| **Avoid area** | Crossed only when there is no other way; crossings bundled, right-angled, as few and short as possible | Walkway |
| **Keep-out area** | Forbidden | Chimney, hatch |

Drawn in the 2D editor's Attic mode with one tool per kind, as polygons or dragged rectangles that snap to other areas, Wall faces, **Headroom** band lines and a 10 cm grid. Snaps are tried in that order, and angles snap to 0, 45 and 90° from the nearest Wall face (Shift frees the angle, Alt turns snapping off). Areas may overlap; the strongest kind applies (keep-out over avoid over trunk). A polygon that crosses itself, or an area under 0.05 m², is refused. An area with part of it outside the building (the top Level's rooms and paired Wall bands) raises the Warning "Attic area outside the building"; a Level without rooms or paired Walls has no building to be outside of, so raises none. Select drags an area whole, by a corner, or by an edge (which stays parallel to itself); double-clicking an edge adds a corner; Delete removes the picked corner (down to 3) or the area. Adding a Level above the top Level, or raising a Level above it, moves the attic areas and roof up and clears the **Eave faces**.

Areas are designations only: they keep no tie to any cable. Adding, moving or deleting one re-routes. A **Crossing** is where a route passes an Avoid area; it is derived, not saved. To forbid crossing a walkway, change its Avoid area to a Keep-out area; the router goes around or warns when no route exists.

**Routing graph**

- Nodes: device and box positions, **Drill points**, attic grid points, attic area corners, wall zone corners.
- Edges: straight runs in the attic, along wall zones and device stubs, vertical **Drops**.
- Shortest path (A\* or Dijkstra) on edge costs. To bundle cables, edges that already carry cables get cheaper.

**Router quality**

- Cables are routed in a fixed order (farthest box first), then improved by rip-up-and-reroute passes (max 3, or until nothing changes). Deterministic.
- **Waypoints** and pinned boxes stay fixed in every pass; they are the only routing pins.
- **Incremental by default:** after a change, only affected cables are re-routed; the rest are kept. **Re-optimize** runs the full router and shows the gain before the user accepts.
- A **Route summary** (total cable length, drill points, share of attic cable inside Trunk areas, with the change since the previous result) is shown after every re-route.

**Dragging in 3D**

- Every cable has its own handle: drop it on empty attic space and it gets a pinned **Waypoint**. Dragging a run of several cables gives each of them a Waypoint there. Delete or drag a waypoint back onto the path to remove it. Handle details: Milestone 4 map.
- A Waypoint whose cable no longer exists (chain reordered, device moved to another Circuit or deleted) is kept and raises "Waypoint has no cable" (Suggested fix: delete it).

**Hard constraints**

- No route through a keep-out area or an opening.
- No boxes in the attic.
- Drops are vertical.

**Cost weights (defaults, editable per stage)**

| Rank | Attic level | Room level |
| --- | --- | --- |
| 1 | Most cables in shared runs | Shortest length |
| 2 | Fewest drill points | Fewest drill points |
| 3 | Shortest length | Fewest bends |
| 4 | Fewest bends | Shared runs |

All costs are integer mm-equivalents and multiply. Defaults: shared edge ×0.4 attic / ×0.9 room level; Drill point +3000 / +1500; bend +150 (45°) / +300 (90°); Trunk area ×0.5; Avoid area ×10; Headroom under 0.5 m ×1.5, 0.5–1.2 m ×1.2. Weights are saved in the project and edited under Routing settings (with Reset to defaults); a change re-routes everything. A cable with a Waypoint inside a Keep-out area may cross it (×1000) and raises "Route through keep-out". A box above its Level's ceiling raises "Box in the attic" (Suggested fix: move it into the upper wall zone).

**Room level**

- Wall zones and the attic are both allowed. Each drill point (ceiling or partition wall) adds a fixed, editable cost; the attic wins only when it saves enough length.
- A wall device is reached either by a drop straight above it continuing as its device stub (default), or by a shared drop along the upper horizontal wall zone and then its device stub. Drill point cost decides.
- **Wall zones:** project default with per-room override. Modes: vertical only, + upper horizontal zone, + lower horizontal zone. Sizes from DIN 18015-3: horizontal 15–45 cm below the ceiling and above the floor, vertical 10–30 cm beside openings and corners. Device stubs are vertical only and run from the nearest horizontal zone to a device outside the zones (DIN 18015-3; secondary sources). A drop straight above a device passes through the upper horizontal zone and continues as its device stub.
- Cables run on the zone centre lines (30 cm below the ceiling or above the floor, 20 cm beside corners and opening jambs); project default mode: vertical + upper zone. No wall zone through an opening; outer Wall faces carry only device stubs, reached through an exterior-wall Drill point behind the device.
- **Several Levels:** a Drop may continue down a Wall that stands on a Wall of the Level below (faces within 10 cm), through a floor Drill point. Ceiling lights under an occupied Level are reached by **Ceiling runs**: right-angled, from the upper wall zone of the nearest Wall face, at twice the length cost, no Drill point. Otherwise: "No route found".

## Circuits and board

The tool proposes circuits, RCD groups and the DIN rail layout. The user can change all of them.

**Circuit proposal**

- Uses a per-project **Circuit group** table (name, kind, room types, default protection). Pre-filled:

| Circuit group | Room types |
| --- | --- |
| Lighting – Kitchen/Dining | kitchen, dining, pantry, utility, laundry, closet |
| Lighting – Living/Bath | living, bathroom, wc, hallway, stairs |
| Lighting – Bedrooms | bedroom, office |
| Lighting – Outdoor | outdoor |
| Lighting – Other | garage, shed, workshop |
| Sockets – Kitchen counter | kitchen (counter) |
| Sockets – Living/Dining | living, dining, hallway, stairs |
| Sockets – Bedrooms | bedroom, office |
| Sockets – Bathroom | bathroom |
| Sockets – Utility | utility, laundry |
| Sockets – Other | garage, shed, workshop, outdoor |

- New devices join their group's circuit automatically. A group over a limit (outlets, load) splits into numbered circuits, rooms kept together. Dragging a device to another circuit pins it. Grouping uses room type, never the room name.
- Wet rooms (bathroom, utility, laundry) get their own socket circuit.
- Each catalog appliance type sets default `dedicated`, `direct` and ending (socket or hardwired connection box), all overridable per device. No power threshold.
- Default protection: sockets B16 + 2.5 mm², lights B10 + 1.5 mm². Editable defaults, checked by the validator.

**Supply and phases**

- Project setting: 1-phase or 3-phase, plus the main fuse rating.
- 3-phase: the tool assigns phases to balance the load and warns when one phase is overloaded.
- 3-phase devices get 5-core cables and 3-pole protection.

**Load model**

- Each device has a **Design load** (catalog default, e.g. oven 3500 W, light point 60 W, general outlet 200 W) and a **Continuous load** flag.
- Assessed circuit load = continuous loads + **Diversity factor** × other loads. Diversity factors per circuit kind are rule set parameters (sockets 0.5, lights 1.0, dedicated 1.0).
- The same sums feed the breaker check, phase balance and the main fuse check.

**RCD groups:** the tool proposes a grouping (RCD per group, or RCBO per circuit) and by default puts every final circuit under 30 mA. The user can change it; the validator warns only where the standard requires an RCD.

**RCD grouping:** at most 6 circuits per RCD (parameter). Lighting and sockets of the same room type go on different RCDs, so one trip never leaves a room both dark and without power.

**Board:** only the main board is in the plan, as a device with a position; exactly one per project. Sub-boards (e.g. garage, attic) that group end devices are a later version. The tool outputs a proposed DIN rail layout and a module list. The user rebuilds it in Schneider eDesign by hand; there is no known import format.

| Position | Content |
| --- | --- |
| Row 1 | Main switch, SPD type 1+2 (default on; MSZ HD 60364-4-443, `verify`), phase indicator lamps |
| Next rows | Each RCD followed by its MCBs; a group wraps to the next row, never split across a gap |
| After | RCBOs, grouped by room type |
| Last row | Impulse relays, bell transformer, reserve |
| Spare | 20% free modules (parameter) |
| Enclosure | Smallest standard size that fits: 12- or 18-module rows, 2–6 rows |

## Rules and validation

The tool warns about rule violations but never blocks a change. Each change starts a new full check. Where a fix is obvious, the warning carries a **Suggested fix**; applying it pins the changed value.

**Rule set**

- A rule set is data (JSON), not code. One rule = id, scope, check function name, parameters, message, source reference, `verify` flag.
- `verify` = true until the user confirms the reference against the standard.
- v1 rule set: "HU default", based on MSZ HD 60364, with DIN 18015-3 installation zones.

**Checks in v1**

| Check | Default parameters | Suggested fix |
| --- | --- | --- |
| Breaker rating vs. cross-section | B16 needs ≥ 2.5 mm², B10 ≥ 1.5 mm² | Upsize cable or downsize breaker |
| Voltage drop per circuit, from routed length | 3% lighting / 5% other, from the meter, incl. 1% upstream drop (MSZ HD 60364-5-52 Annex G) | Upsize cross-section |
| Assessed load vs. breaker | > A × 230 V × 0.8 | Split circuit |
| Phase balance, total load vs. main fuse | — | Move circuits between phases |
| Outlets per circuit | > 6 per general B16 circuit, > 4 per kitchen counter circuit | Split circuit |
| 30 mA RCD | Socket circuits ≤ 32 A and dwelling lighting circuits (MSZ HD 60364-4-41:2018, clause 411.3.3/411.3.4 — verify). Outdoor: HU allows 100 mA, not as sole protection | Assign to an RCD group |
| IP rating by room type | IP44: outdoor, bathroom, utility, laundry, garage, workshop, shed. IP20: all others (common practice, `verify`) | Set device to the minimum IP rating |
| Roof too steep to draw (rule 12) | Top Level only: the roof would rise more than 10 m above the attic cable plane anywhere over the building. The roof is drawn cut off at 10 m; the pitch is never changed. The row selects the Level and frames its roof in 3D (if 3D is on) | Check the roof pitch on the top Level (a typo such as 450° instead of 45°) |
| Topology | Box in the attic; route through an opening or keep-out area; no route found; feeder core overflow | Move box; add a Waypoint; change an Avoid area to Keep-out |

**Later:** terminal capacity, bathroom zones (MSZ HD 60364-7-701), pure DIN 18015 rule set.

Each warning links to its objects and shows them in 2D and 3D.

## Bill of materials

The BOM is computed from the model, never typed by hand.

**1. Cable totals per type**

Length per cable = routed length + slack at each end + waste factor.

| Item | Default (editable per project) |
| --- | --- |
| Slack at each box end | 20 cm |
| Slack at the board end | 1 m |
| Waste factor | 10% |
| Device stub | No extra slack (already routed length) |

Socket and light chains: one cable piece per hop, with slack at both ends.

**2. Parts count**

- Boxes by type: device box, deep box, room junction box.
- Wago connectors by size, counted from the joints. Example: a mid-chain socket has 3 conductors × (in + out + lead) = 3 × 3-way Wago. The last socket uses its terminals.
- Sockets by gang count; devices, breakers, RCDs, impulse relays from the circuit and board model.
- Drill points, per ceiling and partition wall.

**3. Cable list and conduit suggestion per segment**

For each shared attic run, crossing or drop: length, cables in it (count × type), and the smallest catalog conduit (or n equal conduits) whose **Fill ratio** stays within the limit for its cable count. Method: [`docs/reference/conduit-fill.md`](reference/conduit-fill.md). Fill uses the cables' outer diameter. The suggestion is advisory; the user decides on site.

**Export:** CSV and a printable page.

## Catalog

Generic types only. Per type:

- Devices: allowed mounts, default height above floor (wall mounts), default design load, continuous, IP rating, dedicated, direct, ending, gang count. Shown in 2D with DIN EN 60617-11 installation plan symbols, drawn by Wirepath (`verify`).
- Openings: kind (door or window), width, height, sill, hinge, swing. Defaults include Door 90 (900×2100, sill 0), Window 120 (1200×1200, sill 900), Patio door (window, 900×2100, sill 0) and Passage (door, hinge none).
- Cables: cores, cross-section, outer diameter.
- Conduits: nominal size, inner diameter, kind (rigid or corrugated).

All values are editable defaults; outer and inner diameters vary by manufacturer.

## UI views

All views show the same **Working state**. A change in one view updates all the others.

| View | Purpose | Key functions |
| --- | --- | --- |
| 2D plan editor | Build the building and place devices | Draw walls, openings, rooms (with room type); trace over an image; set levels; place devices and boxes; draw trunk, avoid and keep-out areas |
| 3D view | Check the real routes (Milestones 4–5) | Translucent walls and ceilings, attic visible; color per circuit; click a segment for its cable list and conduit suggestion; drag cables (Waypoints) and boxes; filter by circuit or level; route summary; Re-optimize. **Milestone 3 ships the view-only subset:** every Level at its elevation, Walls with Openings cut in (glass in windows), floor slabs, devices as boxes with their symbol at their height, room floors, the roof with knee walls and gable infills, and the attic areas; see-through Walls and upper slabs; click selects in the shared inspector; "Show Levels up to …" and Roof switch; Oblique / Top / Front presets and Frame (with 2D off, the presets and Frame sit on the 3D rail). Routes, circuit colours, dragging and pinning arrive in Milestones 4–5 |
| Circuit list | Check and change circuits | Devices per circuit, breaker, RCD group, phase, assessed load, length, voltage drop; drag devices between circuits |
| Board layout | Prepare eDesign input | Proposed DIN rail rows and modules; printable |
| BOM | Order materials | Cable totals, parts count, segment cable lists and conduits; CSV export |
| Warnings panel | Fix problems | All warnings; click to show objects in 2D and 3D; apply suggested fixes |
| Snapshots | Experiment safely | Save a named snapshot; list with parents (e.g. "v21 ← v12"); restore into the working state |

**2D / 3D panels (Milestone 3):** the top bar has 2D and 3D toggles (Alt+2, Alt+3). Both on gives a split stage with a draggable divider, 2D on the left; at least one panel stays on. With 2D off, the rail becomes a view-only 3D rail. Panel layout and camera last for the session and are not saved in the project. All editing stays in 2D.

3D target look: a translucent house with color-coded cables that follow the real paths.

## Open topics

- [x] Conduit fill limits: source is US NEC Chapter 9 Table 1 (common practice); no MSZ limit found
- [x] DIN 18015-3 device stubs: confirmed (vertical only, from nearest horizontal zone)
- [x] 30 mA RCD: sockets ≤ 32 A + dwelling lighting (MSZ HD 60364-4-41:2018); clause number still to verify
- [x] IP rating minimums per room type (see Rules)
- [x] Room type labels and suggested names: [`docs/reference/room-types.md`](reference/room-types.md)
- [x] Name: "Wirepath" kept for public use. Known conflict: Wirepath™ is a SnapAV / Snap One brand for residential structured wiring (risk accepted by the user, 2026-11-29)

## Milestones

Each milestone ends with something you can use on your own house.

0. **Visual prototypes:** clickable Artifact pages with sample data, built on `docs/example-floorplan.png`: 3D route view first, then 2D editor, BOM and snapshots, plus a design-token sheet the React app reuses.
1. **Engine core:** data model, JSON schema, project folder with snapshots, sample project. Unit tests only, no UI.
2. **2D editor:** image calibration, wall face tracing and wall pairing, room dividers, rooms with room types, openings, levels and roof, headroom shading, device placement, attic areas. Save, open and snapshot.
3. **3D view (view only):** 2D / 3D panels; the building with see-through Walls, Openings, floor slabs, devices at their heights, the roof and the attic areas; derived, editable **Floor thickness**; an **Alignment point** on Underlays to line up Levels; the "Roof too steep to draw" Warning. No routes, circuit colours, dragging or pinning (Milestones 4–5).
4. **Routing:** routing graph, two-stage router steered by attic areas, drops and device stubs, rip-up-and-reroute, incremental re-route, route summary. Routes shown in 3D with drag and pin.
5. **Wiring and BOM:** conductors, joints, chains, switched outputs, Wago count, slack, cable totals, segment cable lists, conduit suggestion.
6. **Circuits and rules:** circuit proposal, load model, RCD groups, phases, validator, warnings with suggested fixes.
7. **Board layout:** DIN rail proposal (incl. SPD and impulse relays) and print view.

**v1.1:** automatic wall detection and room suggestion from clean CAD/PDF plan images (deterministic image processing).
