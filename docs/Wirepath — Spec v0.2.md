# Wirepath — Spec v0.2

Home electrical planner · Nov 29, 2026 · Milestone 5 rows updated Dec 10, 2026 · supersedes v0.1

Terms in **bold** are defined in [`CONTEXT.md`](../CONTEXT.md). Architectural decisions are in [`docs/adr/`](adr/).

## Goal and scope

Wirepath turns a floorplan and a device layout into a complete house wiring plan, with real 3D cable routes, attic routes steered by the user's Trunk areas and an exact bill of materials. Other tools draw straight lines from switch to light. Wirepath routes each cable through walls, ceilings and the attic, the way it is really installed, and bundles cables into shared runs inside the user's **Trunk areas**.

**User:** one homeowner with strong electrical knowledge, who plans everything from the main board to every end point.

**In scope (v1):**

- Floorplan: trace **Wall faces** over a calibrated image, or draw from scratch. Rooms with a **Room type**, **Room dividers**, doors, windows, floor-to-ceiling height, the attic with a simple roof, and one implicit **Outdoor area** per Level. Every floorplan starts as bare walls with no existing cabling.
- Devices: board, **Sockets**, switches, lights, junction boxes, appliances. Generic catalog.
- Automatic circuit proposal (split by Outlets and assessed load), protection suggestion (MCB per circuit, RCD groups or RCBOs, phases), 1-phase or 3-phase supply, and extra **Meters** (night, H-tariff).
- Light suggestion from the house's orientation and daylight through windows, as a heatmap view.
- Wi-Fi router placement from signal strength, and Ethernet cables routed alongside the electric cables, with RJ45 sockets next to wall sockets.
- Conductor-level wiring model with real 3D routes.
- Attic routes bundled along user-drawn **Trunk areas**, with a conduit size suggestion per segment.
- Rule checks with **Warnings** and **Suggested fixes**, based on Hungarian practice and DIN 18015-3 installation zones.
- Bill of materials: cable pieces and metres per type, boxes and devices, Wago connectors, Conduit per numbered **Segment**, protection, Drill points, with CSV export and an A4 print.
- **Snapshots**: save, restore and branch from any saved state of the plan.

**Out of scope (v1):**

- AI inside the tool. The tool is deterministic.
- Automatic wall detection from the image (planned for v1.1).
- DIN rail board layout (rows, enclosure size, module list, printable board view). The protection suggestion, including each Meter's main switch and SPD, stays in scope as BOM parts.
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
| Project | schemaVersion, meters (a list; see below), defaults, bomSettings, preferences, ruleSet | Defaults: upstream drop. **Meters:** a list with the main Meter always present and Night, H-tariff and Other optional, each with its phases (1 or 3) and main fuse (A); a Circuit belongs to one Meter. **bomSettings:** box slack 20 cm, board slack 1 m, cable waste 10 %, Conduit waste 10 %, fill limits 53 / 31 / 40 %, the Conduit grade per place (attic MÜ I; walls MÜ II or MÜ III). Preferences also hold `wallZoneDefault` (default `vertical+upper`; the per-room `wallZoneMode` is the override) and `routingWeights.attic` / `routingWeights.room` (integers: costs in mm-equivalents, factors in percent, e.g. 40 is ×0.4). Preferences: neutral-at-switch, no-mixing of cross-sections, length unit (mm, cm or m; default mm). Lengths are stored in mm; the unit only sets display and how a bare typed number is read (`600`, `60cm`, `0.6m` are all 600 mm in a mm project). Imperial is accepted as input anywhere a length is typed (`40'`, `12'8"`, `9'-0"`, `3 1/2"`, `8in`) and is converted to rounded whole mm; there is no imperial display or project unit ([Prototype: Full 2D editor](https://github.com/hawle/Wirepath/issues/39)) |
| Snapshot | id, name, parentId, createdAt, plan | Full read-only copy of the plan |
| Level | name, elevation, height (floor to ceiling), roof (kind gable or flat, pitch, knee wall height, once the user changes one; eave Wall face ids once the user picks or unpicks one, which locks them), attic cable plane height | **Floor thickness** is derived, not stored: Level elevation − (Level below's elevation + its ceiling height); the top Level's **Attic floor thickness** is cable plane − ceiling height. Editing one moves the Level and everything above it (or the cable plane). The attic belongs to the top Level, no separate attic Level. Roof is visual only: 3D view and headroom shading; the cable plane is measured from the Level's floor ([Levels, roof and headroom](https://github.com/hawle/Wirepath/issues/25)). Removing a Level removes everything on it (its Spaces, Outdoor Space included, Underlay, Wall faces, Room dividers, Attic areas, and the Openings, devices, Walls, Boxes and cable runs that hang off them) and takes the removed devices out of their Circuits; it is one undoable edit |
| Underlay | levelId, image, calibration (two points + real length), check measurement, placement (offset in plan mm), opacity, optional **Alignment point** (a pixel on the image; schema version 3) | Traced plan image, one per level; the plan origin is independent of calibration ([Underlay calibration](https://github.com/hawle/Wirepath/issues/23)) |
| Space | polygon (outline plus holes; none for outdoor), levelId, kind (room, attic, outdoor), roomType, name, wallZoneMode | Name suggested from room type, numbered when repeated; the numbers are per-type counters in the plan's `counters` (`room-name:<roomType>`), so they are never reused. The loop uses only inner Wall faces: a face is inner when a side of it other than its Wall partner's faces an enclosed region; the outer faces of the outer Walls face the Outdoor area and the band, so a gap in the inner faces stays open. The polygon is re-traced from its Wall faces and Room dividers inside every edit ([Rooms from Wall faces](https://github.com/hawle/Wirepath/issues/27)). A room cut into several loops keeps the largest part with its id, type and name. When a Room divider cut it, each other part becomes a new room of the same type, named with the type's next number ("Kitchen 2"), and the devices in it move there; before the divider is made, the editor asks which part keeps the room's id, name, type and devices (the larger part is preselected, both parts are highlighted on the plan, Enter accepts, Cancel or Esc reverts the divider), and the part not picked, the larger one if the user picks another, becomes the new room; when Wall faces cut it, the other parts stay empty regions for the Room tool or a Rectangle room. Rooms whose loops become one keep their outlines (Room not enclosed) until the user confirms the merge and picks the room to keep; cancelling reverts the whole edit. When the loop no longer closes, the room keeps its last outline (with any corner the edit moved, such as a dragged corner, moved along) and raises "Room not enclosed". A drag's previews skip the re-trace; the committed edit does it. Each Level has exactly one `outdoor` Space (room type `outdoor`, name editable), created with the Level, never deleted, with no polygon: everything outside the outer Wall faces ([Outdoor areas in 2D](https://github.com/hawle/Wirepath/issues/37)) |
| AtticArea | polygon, kind (trunk, keep-out, avoid) | **Trunk area**, **Keep-out area**, **Avoid area** |
| WallFace | a, b (one straight segment), levelId | Drawn by the user; a drawn polyline makes one face per segment ([Wall face tracing](https://github.com/hawle/Wirepath/issues/26)) |
| Wall | faceIds (1 or 2), span along each face, thickness (measured, or project default when unpaired), height, material | Derived: parallel faces 5–70 cm apart, one Wall per overlapping stretch; a face may be in several Walls |
| RoomDivider | polyline, levelId | No wall, no cables. Both ends lie on a Wall face or another Room divider |
| Opening | wallFaceId, type, kind (door or window), offset, width, height, sill, hinge (left, right, none), swing (toward the face's side or the partner's; only when hinged) | Blocks routes and drill points; references the drawn Wall face, not the recomputed Wall, and cuts through the Wall band onto the partner face. Catalog Opening type supplies width, height, sill, hinge and swing; all overridable. Touching Openings count as one span; a double door or window is two singles ([Openings on Wall faces](https://github.com/hawle/Wirepath/issues/35)) |
| Device | type, mount (wall, ceiling, exterior wall), wall and exterior-wall: wallFaceId, offset, height above floor; ceiling: x, y; spaceId (derived), gangs, designLoad, continuous, ipRating, dedicated, direct, ending | Catalog type supplies defaults; all overridable. Mount follows from the click; a wall device moves with its face; a ceiling device sits at the Level's ceiling (or the attic cable plane in Attic mode) ([Device placement in 2D](https://github.com/hawle/Wirepath/issues/28)) |
| Box | id, type (`room-junction` only), position, spaceId, crossSection, locked | Only Room junction boxes are saved; the Device, Deep and Connection boxes are derived from the devices (see Wiring model). A Room junction box is locked once proposed; moving or placing one locks it, and Unlock clears it. User-placed boxes get counter-based ids, `box-<n>` (a proposed box's id is derived from its room and cross-section). Outdoor boxes on an exterior Wall are allowed |
| CircuitGroup | name, kind (lights or sockets), roomTypes, breaker, crossSection | Project table; produces one or more circuits, split by Outlets and assessed load |
| Circuit | id, name (optional), user (optional), groupId, meter, crossSection, breaker (curve, A, poles), rcdGroup (or RCBO, or No RCD), phase, devices, lockedDeviceIds, starWiring, locked order | Proposed, editable. `name` is the user's name for it (absent: the Circuit group's, or the dedicated device's, shows); `user` marks a Circuit the user added (Circuits tab, New circuit): it has a `groupId`, is kept while empty, and is the only kind that can be deleted. Meter, 30 mA RCD, breaker, phase and Cross-section carry the proposal and each has a lock; an edit locks only the field it changes. The Cross-section comes from the group, or from the rating for a dedicated appliance. Moving a device onto a Circuit locks it there (`lockedDeviceIds`); Back to suggestions clears every lock (and keeps the Circuits the user added). The **locked order** holds the Feeder / Hub link box order and the order of each chain with its split points; it is saved only once the user locks it (any reorder or split locks it). Saved as `lockedOrder: { boxIds, chains: [{ boxId, deviceIds }] }`: `boxIds` in Feeder / Hub link order, each chain hangs off a box in `boxIds`, and a split chain is two chains from one box |
| SwitchedOutput | id, circuitId, lights, switches (each a switch and its gang), mode (travelers or impulse relay), locked | Switch links (which light a switch gang controls) are proposed, and locked when the user changes them (`locked`; a locked output with no lights means its gang controls no light). A gang is on one output at most. No UI sets `mode` in Milestone 5 (only a test hook sets `impulse-relay`). Impulse relays route like a normal light Circuit |
| Cable | type (a catalog cable type, e.g. `MBCu (NYM-J) 5×1.5`), single cores (flag), from, to, circuitId, kind (`feeder`, `hub-link`, `chain-hop`, `switch-cable`, `direct`), locked, route | The proposal sets the type: the catalog **Sheathed cable** with the fewest cores that carries the cable's roles, in its Circuit's Cross-section. A type the user picked and a switch to **Single cores** are saved and locked. When the cores overflow the largest catalog cable the cable is split into parallel Cables of their own, with ids derived from the cable they split from, and raises "Cable core overflow". Routing ignores the type |
| Conductor | cableId, role (L, L1, L2, L3, N, PE, Ls, Lp, traveler), csa mm², colour | One per core, **Spare cores** included. Derived, never saved (ADR-0003); colours are data per catalog type and role |
| Joint | location (box or device terminal), circuitId, role, conductors, connector (Wago 2-, 3-, 5-way, two linked by a jumper past 5, or terminal) | Derived, never saved. One per Circuit per role in each box; PE is never shared between Circuits. Counted in the BOM |
| Route | cableId, legIds, waypointIds | Owned by one cable; a cable with no path has no Route and its last route is not kept (Warning "No route found"). No `lockedTrunkIds`, no `locked` |
| Waypoint | cableId, position (3D, integer mm, on the 100 mm lattice), end (`from` or `to`, only for a Waypoint at ceiling height that moves a Drop) | One cable per Waypoint. The only routing lock besides a locked box. Kept when its cable is gone (Warning "Waypoint has no cable") |
| Route leg | path (3D polyline, integer mm), kind (`attic`, `drop`, `wall-zone`, `device-stub`) | One cable's piece of route (the saved `Segment` of Milestone 4, renamed in Milestone 5; **Segment** now means only the numbered BOM stretch). A Ceiling run is a `wall-zone` leg. No `trunkId`, `drillPoints` or `locked`. Each cable stores its own path; where legs coincide they give the numbered **Segments**, with their cable lists and Conduit suggestions. **Drill points** and Crossings are derived from the paths, never saved. There are no Trunk or Crossing objects, and no `dismissedCrossings`: to dismiss a Crossing the user changes the Avoid area to a Keep-out area ([Routing data model](https://github.com/hawle/Wirepath/issues/157)) |
| Warning | ruleId, severity, objectIds, params, message, fixes, unverified | Never blocks a change. `severity: "error"` is a **Safety Warning** (red), `"warning"` is amber. `fixes` is a list of at most two **Suggested fixes**, each naming its edit. `unverified` marks a Warning from a `verify` rule the project has not confirmed. `params` are the values the UI's message catalog fills into the text for `ruleId`; `message` is the English fallback |

## Floorplan editor workflow

1. Upload a plan image, or start empty.
2. Calibrate: drag two points onto a known edge (a loupe shows the pixels under the pointer) and type the real length; on the first calibration point A lands on the plan origin, which never moves afterwards. A second measurement (the check measurement) verifies it; more than 2% off raises a Warning, and its row opens Calibrate. Recalibrating a Level that has been traced asks "Scale plan with image" (the positions of everything on that Level scale about the origin, heights never) or "Keep plan, move image" (only the Underlay changes). The image is locked while tracing; opacity, Move image, Replace and Remove are in the inspector. An image loaded on a Level with no Underlay stays in memory, uncalibrated, until its first calibration stores the file.
3. Trace **Wall faces** (inner and outer lines). The tool pairs parallel faces 5–70 cm apart into a **Wall** and measures its thickness (e.g. 60 cm exterior, 12 / 20 / 35 cm partitions). A stretch of face with no partner raises a warning and uses the project default thickness until fixed, unless it lies inside another Wall (corners, T-junctions): it crosses the strip between that Wall's two faces, at most 70 cm past the end of its band. A pair is a Wall only where each face is the other's nearest candidate. An unpaired stretch is stored as a Wall of one face, whose ID adds its span. The Wall face tool draws single faces or a face with its partner. Its corners snap to endpoints, faces and their extensions, 0/45/90° from the last corner and alignment with other corners; the face under the cursor wins over an endpoint that is not on it (such as the end of the other face of a thin Wall). Over an **Underlay**, the image says where a corner on a face or on the 0/45/90° line goes along it: there a Wall's extension or a line through its corner pulls the corner only when that Wall's end or corner is within 70 cm (the same or the next Wall), not from across the house, and an endpoint and a crossing of lines are equals (the nearer wins).
4. Move, delete and add face lines; add a room as a rectangle of 4 inner faces. Dragging a corner moves only that point: it sticks to the line of a face that meets there, then breaks free past a tolerance. Dragging a face's midpoint moves the face straight across, never along. The inspector edits a face's length and direction and a Wall's thickness; a typed thickness keeps the selected face (or, for a Wall, the face chosen to stay in place) and puts its partner parallel at that distance. Joined faces, T-junction ends and room corners follow every edit, with one exception: when a corner drag, a face move or a typed length shortens a face, a T-junction end that falls past the face's new end stays where it is (ends never pile onto one point); its room then raises "Room not enclosed" until a Room divider or moving the partition closes it. A face made shorter pulls its Openings and wall devices back onto it, with a one-time note in the status bar.
5. Click inside a closed loop of inner faces to make a room; pick its room type, and the name is suggested. Draw **Room dividers** (face to face, any number of corners) for open-plan splits.
6. Add doors and windows with the Opening tool: click a Wall face to place the catalog width, or drag along it to set the width. Width, height, sill, hinge side and swing come from catalog defaults and can be overridden.
7. Place devices with the Device tool, picking a catalog type in the inspector (grouped by kind): a click inside a room puts a ceiling device at the Level's ceiling, a click on an inner Wall face hangs a wall device there, and a click on an outer face an exterior-wall device (in the Level's Outdoor area, facing away from the building), at the catalog's default height. The cursor snaps to the nearest face within about 30 cm and shows the offset to both ends of it. A wall device stores its face, offset and height, so it slides along the face and moves with it; a ceiling device moves freely, snapping to the room centre, to the room guides (vertical and horizontal lines at ½, ⅓, ⅔, ¼ and ¾ of the room's width and depth, counted on its bounding box and drawn only inside the room; the ones not taken show faintly with their fraction while snapping is on, and the status bar names the one taken, e.g. "Vertical ⅓ · Horizontal ½") and in line with other devices; each axis takes its nearest target, and Alt turns them all off. A mount the type does not allow, a click outside the building that is not on an outer face, a second main board, or a spot inside an Opening (height counted: below a sill is fine), is refused with a status-bar hint. A device's Space is derived inside every edit; one outside every room belongs to the Outdoor area and raises "Device outside any room", and an Opening placed over a device raises "Device inside an Opening". The inspector shows catalog values in grey; an override of gangs, design load, continuous, IP rating, dedicated, direct or ending is marked with a dot and a Reset. A project has exactly one main board: its catalog entry greys out once it is placed, and the "no main board" note arms the Device tool with it. Shift-click adds devices of the same type, and the inspector edits them all as one undo step.
   Outside the building is the Level's **Outdoor area**: hatched once the building outline closes, selectable to rename it and list its devices, never drawn.

Per level: floor-to-ceiling height. Attic (top Level only): roof kind, pitch, knee wall height, and the **Eave faces** on the outer Wall faces. A top Level with outer Wall faces always has a roof: a 35° gable with a 300 mm knee wall height until the user changes them, its **Eave faces** proposed on the outer faces of its Walls along the building's long axis (the long sides of those faces' smallest bounding rectangle, faces within about 10° of it; a line on its own carries no eave), re-proposed on every wall edit until the user picks or unpicks one, which locks them (a padlock unlocks them again); the 2D editor shades **Headroom** (< 0.5 m, 0.5–1.2 m, > 1.2 m) in Attic mode to help draw trunk areas. A roof that would rise more than 10 m above the attic cable plane (a typo in the pitch) is drawn cut off at 10 m and raises the Warning "Roof too steep to draw" on the top Level (rule 12); the pitch itself is never changed.

Drill point cost scales with wall thickness.

## Wiring model

The house uses the room-hub model ([ADR-0001](adr/0001-room-hub-wiring.md)).

**Distribution**

- **Feeder:** one cable per **Circuit** from the board to the first **Room junction box** it serves, through the attic, preferring **Trunk areas**.
- **Hub link:** continues a circuit from one room junction box to the next, through the attic or through a partition wall.
- **Direct connection:** a cable from the board straight to one device, with no room junction box. Every direct connection is a **Dedicated circuit**.
- **Topology (Milestone 4):** a pure engine function proposes Circuits, switch links, Room junction boxes, order and cables by kind and endpoints. It never overrides a lock (locked devices, links, boxes, order). The order is straight-line nearest-neighbour: the Feeder goes to the box nearest the board, Hub links to the next nearest, chains run around the Wall faces. A device has one Circuit, so chains stay in their room. Topology Warnings: no main board, more than one board, a light no switch controls, a switch gang that controls no light.
- **Circuit groups** follow room type and/or cross-section, e.g. lighting circuits "Kitchen/Dining", "Living/Bath", "Bedrooms", "Outdoor", "Other (Garage, Shed)"; each group splits into Circuits by Outlets and assessed load (see Circuits and board).

**Room junction boxes**

- One per room and cross-section (no-mixing preference on, default), or one per room (off). Proposed 30 cm below the ceiling above the room's door, on the room side; with two doors, over the wider one (a tie goes nearer the board); with no door, above the middle of the longest Wall face (a tie goes nearer the board). A room's second box (its other cross-section) sits 20 cm beside the first along the face. A proposed box stays where it was first proposed (locked); an unlocked box follows the proposal. The user may also place a box, outdoors on an exterior Wall too; devices in that Space with that cross-section then join it. Without one, outdoor devices hang off the box of the room behind their Wall.
- One box may hold joints of several circuits of the same cross-section.
- **Placing a box:** the Box tool (B) puts one where you click, in the room under the click or outdoors beside an exterior Wall (30 cm below the ceiling, or 2 m up outdoors); with cross-sections kept apart it places one box per cross-section the Space's circuits use. Remove box (in the Circuits page's Inspector, for a picked box) is offered for a placed box only; its devices go back to the proposed box.
- **Editing the order:** in the Circuits page's docked Inspector, Move up / down reorders a Circuit's boxes, Move earlier / later reorders a chain's devices, and Start a new chain here splits a chain at a socket. Any of these locks that Circuit's order; "Back to the suggested order" clears it.
- The tool proposes the position (upper horizontal wall zone, above the door). Dragging the box, in 2D or 3D, locks it.

**Sockets**

- **Socket chains** start at the room junction box. A circuit may have several chains; a chain may cross into an adjacent room (e.g. back-to-back sockets).
- Mid-chain socket: Wago joints connect the incoming cable, the outgoing cable and a short lead to the socket, in a Deep box. Last socket: straight on its terminals.

**Lights and switches**

- **Switch links:** gang 1 of every switch controls all lights in its room (two switches in one room are two-way on one output); gangs 2 and up start unlinked with the Warning "Switch gang controls no light". The user links a gang to lights in any room, which locks the link. *Add switch* places a switch beside the light's room door at 1050 mm, linked to the light (no door: the wall nearest the entrance; an outdoor light gets its switch inside, beside the entrance). It goes 150 mm from a jamb, on the side with more free wall, and moves on 100 mm at a time past other wall devices; in the light's room gang 1 links to the room's lights by itself, and an outdoor light's switch is locked to that light alone. A switch joins the Circuit of the first light it controls (a switch controlling no light joins its room's lights group). An output whose last switch is deleted goes.
- Lights on one **Switched output** form a **Light chain**, looped through the fittings' terminals in the attic. Star wiring is a per-circuit preference.
- **Switch cable:** L, PE and one **Switched line** per gang, plus N when neutral-at-switch is on (default on). PE is always included.
- Two-way and intermediate switching: **Travelers** joined in the room junction box; every switch has its own switch cable to the box (two-way: common, 2 Travelers, PE, + N; intermediate: 4 Travelers, PE, + N). Switch-to-switch travelers are not in v1.
- **Switch on two Circuits:** a switch whose gangs work lights on two Circuits carries an L from each and raises that Warning.
- **Impulse relay** (per switched output, alternative; in Milestone 5 only a test hook sets it): the relay sits on the main board's DIN rail and is counted in the BOM's Protection section. The Feeder and Hub links carry one extra `Ls` and one **Pushbutton line** (`Lp`) per relay, and its pushbuttons count as pushbuttons in the BOM.
- **Riding cores:** a Switched line, an Impulse relay's `Ls` and `Lp`, and two-way Travelers that must reach another box of the same Circuit ride its Feeder and Hub links between the two boxes (1 core per `Ls` or `Lp`, 2 for Travelers on every cable on the way). Two-way Travelers meet in the box of the lights they switch, or in the switches' box when both switches hang off that one box (no Travelers ride to the lights' box then).

**Cable types and cores** (research: [`docs/research/hu-cable-types.md`](research/hu-cable-types.md))

- Every cable is **Sheathed cable** (`MBCu (NYM-J)`) unless the user switches it to **Single cores** (`MCu`, H07V-U). The Hungarian trade name comes first everywhere (BOM, CSV, Inspector); the UI stays English.
- Roles per cable kind: Feeder / Hub link: L, N, PE + cores riding through; socket chain hop: L, N, PE; light chain hop: Ls, N, PE; switch cable as above; Impulse relay pushbutton cable: L, Lp, PE, + N; 3-phase device: L1, L2, L3, N, PE.
- The default catalog has no 4-core type (a 4-core has no blue core), so the pick lands on 5×1.5 with a **Spare core** wherever 4 cores would do. The user can add one to the catalog.
- **Overflow:** a cable whose cores exceed the largest catalog cable is split into parallel cables; the first gets L, N, PE and as many extras as fit, each further cable gets its own PE and the rest, with `Lp` lines kept together. The Warning "Cable core overflow" covers any cable kind and names it. Example: 11 roles at 1.5 mm² become 7×1.5 (L, N, PE, 4 Ls) + 5×1.5 (PE, 4 Lp).
- The user may pick a bigger type for one cable (locked; its Spare cores show). A type with too few cores is kept and raises "Cable has too few cores". The tool always proposes Sheathed cable; Single cores are a locked per-cable choice with one wire per role and no Spare cores.
- **Colours** (HD 308) are data per catalog type and role: 3-core L brown, N blue, PE green-yellow; 5-core adds black, then grey, for Ls, Lp and Travelers in order; 7-core is green-yellow plus numbered black cores with N on core 1 ("1 · N (mark blue)"). Single cores: L brown, N blue, PE green-yellow, Ls black, Travelers grey, Lp black, L1 / L2 / L3 brown, black and grey.
- **Star wiring** stays off (`Circuit.starWiring` is false, no toggle).

**Joints** are only in room junction boxes, Deep boxes and device terminals. Never in the attic. There is one Joint per **Circuit** per role in each box, so two Circuits are never joined by mistake; PE is never shared between Circuits. A Joint is sized to its connector by conductor count: 2 conductors → Wago-2, 3 → Wago-3, 4–5 → Wago-5; past 5, Wagos are linked by a jumper, which takes a slot in each Wago it links (6 → Wago-5 + Wago-3 as 4 + 2, 7 → Wago-5 + Wago-5 as 4 + 3). The BOM's totals count both Wagos of a linked pair and no jumpers; the per-box view shows the jumper.

**Derived boxes** (never placed by hand; only Room junction boxes are saved). Wiring has one derived box per wall device, and the BOM buys one 60 mm coupled box per gang.

| Device | Box | Joints |
| --- | --- | --- |
| Socket, last in chain | Device box | its terminals |
| Socket, mid-chain | Deep box | 3 × Wago-3 (in, out, lead) |
| Switch | Device box | its terminals; an unused N capped with a Wago-2 |
| Ceiling light | none | looped through the fitting's terminals |
| Wall light | Device box (Deep box mid-chain) | its terminals |
| Appliance, socket ending | as a socket | |
| Appliance, hardwired | Connection box | its terminals |

Two Room junction boxes in one room are named with their Cross-section, "Living box (1.5 mm²)".

## Routing model

Routing runs in two stages, as a pure engine function `route(input, previous?, affected?)` with no DOM, clocks or randomness. The input is a plain routing input built from the Plan (no Underlays or Snapshots). The app runs it in a Web Worker. Each stage obeys hard constraints and minimizes a weighted cost. Research: [`docs/research/routing-graph.md`](research/routing-graph.md).

**Stages**

1. **Attic level (the cable plane):** board → room junction boxes (feeders), between boxes (hub links), and board → direct connections. Searches the whole attic floor.
2. **Room level:** room junction box → devices, through **Drops**, **Wall zones** and **Device stubs**, and, when it pays off, the attic.

**Attic areas (drawn by the user)**

| Area | Effect | Example |
| --- | --- | --- |
| **Trunk area** | Preferred: lower edge cost | Along the eaves, near the walls |
| **Avoid area** | Crossed only when there is no other way; crossings bundled, right-angled, as few and short as possible | Walkway |
| **Keep-out area** | Forbidden | Chimney, hatch |

Drawn in the 2D editor's Attic mode with one tool per kind, as polygons or dragged rectangles that snap to other areas, Wall faces, **Headroom** band lines and a 10 cm grid. Snaps are tried in that order, and angles snap to 0, 45 and 90° from the nearest Wall face (Shift frees the angle, Alt turns snapping off). Areas may overlap; the strongest kind applies (keep-out over avoid over trunk). A polygon that crosses itself, or an area under 0.05 m², is refused. An area with part of it outside the building (the top Level's rooms and paired Wall bands) raises the Warning "Attic area outside the building"; a Level without rooms or paired Walls has no building to be outside of, so raises none. Select drags an area whole, by a corner, or by an edge (which stays parallel to itself); double-clicking an edge adds a corner; Delete removes the picked corner (down to 3) or the area. Adding a Level above the top Level, or raising a Level above it, moves the attic areas and roof up, and proposes the **Eave faces** afresh on the new top Level.

Areas are designations only: they keep no tie to any cable. Adding, moving or deleting one re-routes. A **Crossing** is where a route passes an Avoid area; it is derived, not saved. To forbid crossing a walkway, change its Avoid area to a Keep-out area; the router goes around or warns when no route exists.

**Routing graph**

- **Lattice:** 10 cm on the attic cable plane of the top Level, aligned to the dominant Wall direction (the face direction, mod 90°, with the most face length), 8-connected, clipped to the building (rooms and paired Wall bands); a part of the building that stands apart (a detached garage) has its own attic, and nothing joins it to the house, so its Feeder gets "No route found". Edges that enter a Keep-out area are left out; running along its border or ending on it is allowed (an Avoid area also counts only where an edge enters it, a Trunk area wherever an edge touches it). Terminals (boxes, devices, Drops, Waypoints) stay exact and join the 4 lattice points around them through escape edges. Never saved: a Waypoint stores its own integer-mm position, which a drag snaps to the 100 mm lattice (lattice points are whole multiples of 100 mm in the lattice's frame, from the plan origin).
- **Integer lengths:** a lattice edge costs 100 (straight) or 141 (diagonal) whatever the lattice's rotation; every other edge (escape edges, Drops, wall-zone runs, Device stubs, Wall crossings) costs its rounded straight length, `round(sqrt(dx² + dy² + dz²))` of its integer-mm end points. Costs are those lengths times the integer area, Headroom and sharing percents, plus Drill point and bend costs, all in whole numbers.
- **Two Levels and outdoors:** a stacked-wall Drop leaves a room face's vertical zone (20 cm beside a corner or Opening jamb) down to that Level's floor, then through the floor to the room face below that runs the same way round (same side of the Wall) within 10 cm, at the point straight below; above its upper zone that face's column is a Drop, and the floor hole is a ceiling Drill point of the Level below (`drill:ceiling:<level below>:<x>:<y>`). A ceiling device on a Level under another one is reached straight out from the nearest face of its room (the first by id on a tie), up its column from the upper zone to the ceiling and across at a right angle; two such devices in one room are joined straight, or with one bend in the frame of the first one's nearest face, either way round. Ceiling runs cost twice their length; any ceiling device gets them, not only lights. An outdoor device, or an outdoor box within 30 cm of an outer face, is joined to the room face straight behind it by a Device stub through its Wall, whose Drill point sits in the middle of the Wall; above an outdoor box that room face's column is a Drop. An outdoor box beside no Wall with a room behind it gets "No route found".
- **Search:** integer-cost A\* on (point, direction) states, so bend costs are exact; an exact lower bound as heuristic: per goal, the cheapest cost to it with every edge at the lowest price the current `routingWeights` allow (shared, no bends), so it stays admissible as the user edits them; search bounded to the terminals' box plus a margin. Edges that already carry cables get cheaper, which bundles cables.
- **Trunks:** an internal Steiner-tree proposal from the board to every box and direct-connection Drop gives the "on proposal" discount: a proposal edge costs what an edge already carrying a cable costs (the stage's shared-edge percent). A board on a Level under another one has no Drop of its own: the proposal then starts where the first routed cable from the board (a kept one, else the farthest attic-stage cable) rises onto the attic cable plane, and that cable is routed again against it. Never saved or shown.

**Router quality**

- Cables are routed in a fixed order (attic-stage cables, the Feeders, Hub links and direct cables, before room-stage ones; within each, farthest first: integer straight-line mm from the board to the cable's farther end, tie-break cable id), then improved by rip-up-and-reroute passes (max 3, stop when nothing changes; the best pass by total cost is kept, not the last).
- **Deterministic:** integer mm × integer weights (a 45° edge is 141 per 100 mm), no `Math.hypot`, `sin` or `cos` in costs, heap tie-break on (f, h, node index), fixed neighbour order, no time budgets inside the algorithm.
- **Waypoints** and locked boxes stay fixed in every pass; they are the only routing locks.
- **Incremental by default**, after every committed edit (on release, never during a drag). A cable is affected when it is new or its ends changed, or when its path, or its two ends' bounding box plus 1 m, overlaps the edit's dirty region (old ∪ new footprint of everything the edit touched, attic areas included). Affected cables re-route farthest first against the others' fixed usage, with one rip-up pass among them. A full route runs instead when the weights or the wall-zone default change, a Level is added or removed, the cable plane height changes, or more than half the cables are affected. The same saved routes plus the same edit give the same result; an incremental result need not equal a full route.
  - The engine's `rerouteScope(before, after, previous)` picks the affected cables from the routing inputs the saved Routes were worked out from and the edited one, so only what the router reads counts. The dirty region is the plan boxes (2D, at every height) of each Wall face, room face (with its Openings, Walls and Wall-zone mode), cable end and attic area that changed, the changed part of the building outline, and the Headroom bands along changed Eave faces (the whole attic when the pitch or knee wall changes). A Level whose floor or ceiling moved is dirty as a whole. A cable with no saved Route is always routed, so it counts as affected.
- Old routes stay drawn, the affected cables dimmed and "Routing…" in the status bar, while routing runs; a new edit supersedes a running one. The routing result is folded into the edit's undo step (undoing before it arrives cancels the run).
- Opening a project or restoring a Snapshot shows the saved routes as they are and routes only cables with no saved Route.
- **Re-optimize** runs the full router keeping Waypoints and boxes. If the result costs less, the app draws it over the current routes (current dimmed) with the gain (e.g. "−12.4 m cable, −3 Drill points, Trunk share +8 %") and Accept (one undo step) / Discard; any Plan edit discards the preview. If nothing is better, the status bar says "No better routes found."
- **Route summary** (top bar, while Routes is on; derived, never saved): total length (m, 1 decimal), Drill points, Trunk share (share of attic cable inside Trunk areas) and the No route found count (hidden at 0), each with its change since the previous result in this session (none after a reload), e.g. `303 m · 30 drills · 43% trunk −4 m`; full text in a tooltip. Re-optimize sits beside it.
- **Worker:** each run carries a generation number and stale results are dropped; a superseded full run is stopped with `worker.terminate()` and the worker respawned. No `SharedArrayBuffer`. Budgets: incremental < 100 ms, full route and Re-optimize < 2 s (< 3 s on CI for fp-03), transfer < 10 ms, no main-thread task over 100 ms while routing.

**Dragging and locking (2D and 3D)**

- Pick a run and drag its ⊕ handle: every cable of the run gets a **Waypoint** at the drop point. Alt+drag moves only the cable under the pointer; picking a cable in the Inspector puts handles on that cable's runs only ([drag-and-pin prototype](../prototypes/drag-and-pin/README.md)).
- A drag snaps to the 100 mm lattice and stays on its plane (attic, wall zone or ceiling). It is one Plan edit, so it re-routes and undoes as one step. On a wall zone it slides along the nearest room face of the Level (a Waypoint off every face cannot be routed). A new Waypoint goes into its cable's Waypoint order where the run was grabbed along the saved route. In 3D it pauses the camera and drops a dashed line to the floor. "Release to remove the Waypoint" shows when the ◆ is within 22 cm of every locked cable's route without it (asked of a routing Worker of its own when the drag starts; until it answers, a drop moves the Waypoint).
- Dragging a Drop or its Drill point moves the hole in the ceiling (a Waypoint at ceiling height, recording the cable end `from` or `to`); the cable's end then runs along the wall zone to the new hole (the router passes the hole and the attic point above it, so that end reaches it along the wall zone and rises there). The hole goes onto the nearest Wall face top; a ceiling light's own Drop has no handle. A picked box shows a ring around it: the ring drags its Drill point, the middle drags the box (100 mm lattice, at its height). A moved proposed box is locked (closed padlock, "Moved by you, so locked here", Unlock; Unlock lets it follow the proposal again, in the first free slot beside its room's other box); a box you placed just moves. The Inspector names a moved Drop "Drill point · moved by you", with Put the Drill point back; dragging its ◆ back onto the hole the cable would take without it also puts it back.
- Device stubs and a ceiling light's short run up to the plane have no handle.
- Remove a Waypoint by dragging the ◆ back onto the route it would take without it, Delete, Remove Waypoint / Put the Drill point back in the Inspector, or Remove all on a cable row.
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

All costs are integer mm-equivalents and multiply. Overlapping areas use the strongest kind (keep-out over avoid over trunk). Feeders, Hub links and direct cables use the attic-stage weights, chain hops and switch cables the room-stage ones; the area and Headroom factors apply to every attic edge, whichever the cable. A Drill point is part of its edge, so a hole another cable already passes costs the shared-edge share of the Drill point cost. Defaults: shared edge ×0.4 attic / ×0.9 room level; Drill point +3000 / +1500; bend +150 (45°) / +300 (90°); Trunk area ×0.5; Avoid area ×10; Headroom under 0.5 m ×1.5, 0.5–1.2 m ×1.2. Weights are saved in the project preferences and edited in a Routing section of project settings (with Reset to defaults); a change re-routes everything. A cable with a Waypoint inside a Keep-out area may cross it (×1000 instead of the edge being removed) and raises "Route through keep-out" (Suggested fix: delete the Waypoint). "No route found" is raised for any other unreachable target. A box above its Level's ceiling raises "Box in the attic"; it has no Suggested fix (no single Plan edit resolves it: the user moves the box or its device).

**Room level**

- Wall zones and the attic are both allowed. Each drill point (ceiling or partition wall) adds a fixed, editable cost; the attic wins only when it saves enough length.
- A wall device is reached either by a drop straight above it continuing as its device stub (default), or by a shared drop along the upper horizontal wall zone and then its device stub. Drill point cost decides.
- **Wall zones:** project default with per-room override. Modes: vertical only, + upper horizontal zone, + lower horizontal zone. Sizes from DIN 18015-3: horizontal 15–45 cm below the ceiling and above the floor, vertical 10–30 cm beside openings and corners. Device stubs are vertical only and run from the nearest horizontal zone to a device outside the zones (DIN 18015-3; secondary sources). A drop straight above a device passes through the upper horizontal zone and continues as its device stub.
- Cables run on the zone centre lines (30 cm below the ceiling or above the floor, 20 cm beside corners and opening jambs); project default mode: vertical + upper zone. Wall zones exist on room faces only; a wall-zone leg or Device stub through an Opening is refused. A device under an Opening (a socket under a window), whose stub up to the upper zone would cross it, is reached from the lower zone on that face, used for it alone where the room has no lower zone: down the vertical zone beside the Opening's nearer jamb, along the lower zone to below the device, and a Device stub up to it; outer Wall faces carry only device stubs, reached through an exterior-wall Drill point behind the device.
- **Several Levels:** a Drop may continue down a Wall that stands on a Wall of the Level below (faces within 10 cm), through a floor Drill point (a **stacked-wall Drop**); Feeders from a ground-floor board rise the same way. Ceiling lights under an occupied Level are reached by **Ceiling runs** (a `wall-zone` leg): straight out at a right angle from the nearest face's upper zone, light to light with at most one bend, at twice the length cost, no Drill point. Where faces do not line up: "No route found".
- **Outdoor:** routes stay on the room side, with a Drill point through the exterior Wall behind the device; a user-placed outdoor box is reached by a Drop on the inside face above it plus that Drill point.
- **Between rooms:** Hub links, and Socket chains crossing into the next room, search the attic graph plus upper-wall-zone edges; passing a partition Wall adds a Drill point. Proposed chains stay in their room (a device has one Circuit), so a chain crosses only where the user makes it, for example to a box they placed; the router routes it the same way.
- **Derived, never saved:** Drill points (merged where several cables pass one hole; ids from the position and the ceiling or Wall passed) and Crossings (the parts of routes inside Avoid areas).

## Circuits and board

The tool proposes circuits and their protection (MCB, RCD group or RCBO, phase). The user can change all of them.

**Circuit proposal**

- Uses a per-project **Circuit group** table (name, kind, room types, default protection). Pre-filled:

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

- Every room type is in one lights group and one sockets group, so a new project leaves no device off a Circuit. Lights and switches join a lights group, sockets and appliances that are not dedicated a sockets group. Circuits are labelled in board order: L1… for the lights groups, S1… for the sockets groups (each in the table's order), D1… for dedicated Circuits. A device whose room type no group covers (the user removed it) stays on its Circuit, or is Not on a circuit.
- New devices join their group's circuit automatically. Grouping uses room type, never the room name. Dragging a device to another circuit locks it there.
- **Splitting** ([Grilling: Circuit splitting and load model](https://github.com/hawle/Wirepath/issues/229)): a socket Circuit is split over 6 **Outlets** (a 2-gang Socket counts 2) whatever its breaker, and any Circuit when its assessed load is over A × 230 V × 0.8. The tool walks the rooms in Feeder / Hub link order from the board and fills a Circuit until the next room won't fit; that room starts the next. A room over the limit on its own is split along its Socket chain order, the only time a room is split. Split Circuits are named "Sockets – Bedrooms (1)", "(2)"… (the number only when there are two or more); a name the user typed is never changed; codes (S3, S4…) stay in board order.
- **Splits are sticky:** devices keep their Circuit while it is within limits and only a group that goes over is split again; Circuits never merge by themselves, and an emptied proposed Circuit is dropped; a new device joins its room's Circuit (the last in chain order in a split room); a room new to the group joins the nearest Circuit in Feeder / Hub link order with room left, else the group splits again; lowering a group's breaker splits it again by the new load limit. **Re-optimize** splits every group again from scratch, redoes the unlocked phases and re-proposes the unlocked RCD groups, besides the full re-route.
- **Locks hold through every split:** locked devices stay and count toward their Circuit's limit; Circuits the user added are never filled by a split; a locked Switched output's lights stay together; a Circuit with a locked order is never split, and going over its limit raises "Locked order over its limit" with the fix "Split circuit". Dedicated Circuits are never split, and raise a Warning when their load is over the breaker.
- Wet rooms (bathroom, utility, laundry) get their own socket circuit (the Bathroom and Utility groups; two bathrooms share one until a limit splits it).
- Each catalog appliance type sets default `dedicated`, `direct` and ending (socket or hardwired connection box), all overridable per device. No power threshold.
- Default protection: sockets B16 + 2.5 mm², lights B10 + 1.5 mm². Editable defaults, checked by the validator. A dedicated appliance gets B16 at least, or more when its assessed load needs it: B20 and B25 take 4 mm²; above 25 A the tool raises "No catalog cable for this load" (a Safety Warning). The curve comes from the catalog device: C for the AC unit, B otherwise. Two catalog devices are new: **AC unit** (2500 W, continuous, dedicated, direct, C curve) and **Boiler** (2000 W, continuous, dedicated, direct, B curve).

**Supply and phases**

- **Meters** (Project settings → Supply): the main Meter is always there; Night, H-tariff and Other are optional. Each has its own phases (1 or 3) and main fuse, and all are sections of the one main board, so cables still start there. A Circuit stays on the main Meter until the user moves it (locking it). Each extra Meter gets its own RCD, even with one Circuit, and has its own main switch (2P / 4P 40 A) and SPD (T1+T2, 1+1 / 3+1), which show on the board strip and in the BOM.
- **Phases** are assigned per Meter, largest assessed load first onto the least-loaded phase; 3-phase Circuits go on all three, and locked phases are placed first. Phases are sticky: a new Circuit goes to the least-loaded phase. The tool warns when a phase is overloaded or the main fuse exceeded.
- 3-phase devices get 5-core cables and 3-pole protection; their per-phase current is P / (3 · 230).

**Load model**

- Each device has a **Design load** (catalog default, e.g. oven 3500 W, light point 60 W, general outlet 200 W) and a **Continuous load** flag.
- Assessed circuit load = continuous loads + **Diversity factor** × other loads. Diversity factors per circuit kind are rule set parameters (sockets 0.5, lights 1.0, dedicated 1.0). A Socket's Design load counts once (200 W) whatever its gangs; lights count by load only.
- The same sums feed the breaker check, phase balance and the main fuse check.
- **Voltage drop** (research: [`docs/research/voltage-drop-protection.md`](research/voltage-drop-protection.md)): `Δu% = 100 · b · (0.0225 / S) · L · I_B / 230` (b = 2 on 1-phase, 1 on 3-phase; cos φ = 1, no reactance). I_B is the assessed load current, not the breaker rating (per phase, P / (3 · 230), on a 3-phase Circuit). L is the route length to the Circuit's farthest device along its own cables, plus slack at each box end and the board, without waste. The 1 % **Upstream drop** is added. Unrouted cables are not checked.

**RCD groups:** the tool proposes a grouping (an RCD per group, or an RCBO per circuit) and by default puts every final circuit under a 30 mA type A RCD. The user can change it (move a Circuit, new RCD, No RCD, RCBO on or off); the validator warns only where the standard requires an RCD. "RCD groups | RCBO per circuit" is a project choice (Project settings → Rules and the Circuits page header, default RCD groups).

**RCD grouping:** the main Meter has at least 2 RCDs, with at most 6 circuits per RCD (parameter). Light circuits never share an RCD with the socket circuits of the same rooms, so one trip never leaves a room both dark and without power; kitchen sockets and appliances fill by count, so the kitchen's sockets may share an RCD with its lights. RCDs are named "RCD 1"… and rated 40 A (editable per RCD), 2P on 1-phase and 4P on 3-phase. RCD groups are sticky like phases: they stay on a change, and a new Circuit joins the RCD that fits. An RCD group holds Circuits of one Meter only.

**Board:** only the main board is in the plan, as a device with a position; exactly one per project. Sub-boards (e.g. garage, attic) that group end devices are a later version. The protection suggestion shows on the Circuits page (board strip and cards) and its devices (main switches, SPDs, RCDs, MCBs, RCBOs, Impulse relays) are counted in the BOM's Protection section per Meter, by rating and poles. There is no DIN rail layout in v1: the user lays out the board in Schneider eDesign by hand.

## Rules and validation

The tool warns about rule violations but never blocks a change. Each change starts a new full check. Where a fix is obvious, the warning carries a **Suggested fix**; applying it locks the changed value.

**Rule set**

- A rule set is data (JSON), not code. One rule = id, scope, check function name, parameters, message, source reference, `verify` flag.
- `verify` = true until the user confirms the reference against the standard. A rule with `verify` set is shown as **Unverified**; a Confirm button in Project settings → Rules (which can be undone) confirms it for this project only, and until then its Warnings carry an "Unverified" tag.
- Every rule number is a rule set parameter, editable in Project settings → Rules (the default shows in grey; an override gets a dot and a Reset). The project keeps its overrides apart from the defaults and the rules it has confirmed. Lists (room types that need IP44) are fixed in v1.
- v1 rule set: "HU default", based on MSZ HD 60364, with DIN 18015-3 installation zones.

**Checks in v1**

| Check | Default parameters | Suggested fixes (at most two, each Locks only its field) |
| --- | --- | --- |
| Breaker rating vs. cross-section (red) | B10 needs ≥ 1.5 mm², B16 ≥ 2.5 mm², B20 and B25 ≥ 4 mm² | "Use B10" / "Use 2.5 mm²" (the next rating or Cross-section that fits) |
| Voltage drop per circuit, from routed length | 3% lighting / 5% other, from the meter, incl. 1% upstream drop (MSZ HD 60364-5-52 Annex G) | The next Cross-section up |
| Assessed load vs. breaker, dedicated Circuits included | > A × 230 V × 0.8 | "Split circuit" (splits as Re-optimize would and clears that Circuit's locked order and Locked devices) |
| Phase balance and main fuse, per Meter (rules `phase-balance` and `main-fuse`; Warnings `phase-imbalance` and `main-fuse-exceeded`) | Imbalance when two phases of one Meter differ by more than 4.6 kVA (20 A, as in the German TAB rule; `verify`); main fuse exceeded is red | "Rebalance phases" (only the unlocked phases of that Meter; no fix when the locked phases alone break it) |
| Outlets per circuit | > 6 per socket circuit (a 2-gang Socket counts 2); no kitchen counter special case | "Split circuit" |
| 30 mA RCD (red) | Socket circuits ≤ 32 A, dwelling lighting circuits and every bathroom Circuit (MSZ HD 60364-4-41:2018, clause 411.3.3/411.3.4 — verify). Fires when the user picks No RCD or takes a Circuit off its RCD. 100 mA RCDs are out of scope | "Add to RCD n" (the least-full allowed group, else a new RCD); with RCBO per circuit on, also "Use RCBO" |
| IP rating by room type (red) | IP44: outdoor, bathroom, utility, laundry, garage, workshop, shed. IP20: all others (common practice, `verify`). Applied to the houses as drawn | "Set IP44" (the device's IP override) |
| Roof too steep to draw (rule 12) | Top Level only: the roof would rise more than 10 m above the attic cable plane anywhere over the building. The roof is drawn cut off at 10 m; the pitch is never changed. The row selects the Level and frames its roof in 3D (if 3D is on) | Check the roof pitch on the top Level (a typo such as 450° instead of 45°) |
| Topology | The Milestone 4 Warnings (box in the attic, route through keep-out, no route found, Waypoint has no cable, …) plus Cable core overflow, Cable has too few cores and Switch on two Circuits | "Delete Waypoint(s)" for Route through keep-out and Waypoint has no cable; the others have no fix (no single Plan edit resolves them) |

**More Warnings (Milestone 5):** Switch on two Circuits; Cable has too few cores; Locked order over its limit (fix "Split circuit"); a Meter without an RCD (fix "Add to RCD n"); No catalog cable for this load (red); and three amber RCD Warnings, "Only 1 RCD on the main Meter", "RCD n has 7 Circuits (max 6)" and "Lights and sockets of the same rooms share RCD n", each with the fix "Re-propose RCD groups", which unlocks the RCD groups and proposes them again.

**Severity:** **Safety Warnings** (`severity: "error"`, red) are breaker too big for the cable, missing 30 mA, main fuse exceeded, IP rating too low and No catalog cable for this load; every other Warning is amber. A Warning goes only when the plan no longer breaks its rule; the user cannot dismiss one. A locked choice that breaks a rule is kept and raises its Warning.

**Later:** terminal capacity, bathroom zones (MSZ HD 60364-7-701), pure DIN 18015 rule set.

Each warning links to its objects and shows them in 2D and 3D.

## Bill of materials

The BOM is computed from the model, never typed by hand.

**1. Cable pieces and totals per type**

Cables with no route are left out of every total (a banner lists them with Show on plan); there are no estimated lengths. Length per piece = routed length + slack at each end, + waste factor.

| Item | Default (editable per project) |
| --- | --- |
| Slack at each box end (Room junction boxes included) | 20 cm |
| Slack at the board end | 1 m |
| Cable waste factor | 10% |
| Device stub | No extra slack (already routed length) |

Socket and light chains: one cable piece per hop, with slack at both ends; each parallel overflow cable is its own piece. Pieces show to 0.1 m and a type's total rounds up to whole metres, with a buy hint from the sold length (`1 × 100 m ring + 6 m cut`). A Single cores type gets a row per Cross-section and colour ("MCu 1.5 blue 42 m"). Each piece lists its Circuit, from → to, its Conductors with their colours and the Segments it runs through.

**2. Parts count**

- Boxes by type: Device box (one HU coupled 60 mm box per gang), Deep box, Room junction box, Connection box.
- Wago connectors by size (2 / 3 / 5), counted from the Joints, with a Totals / Per box / Per Circuit view. Example: a mid-chain socket has 3 conductors × (in + out + lead) = 3 × 3-way Wago. The last socket uses its terminals. Totals count both Wagos of a jumper-linked pair and no jumpers.
- Sockets by gang count (frame + inserts); switches by kind (1-gang, 2-gang, two-way, pushbutton; an Impulse relay's switches count as pushbuttons); lights as "light outlet" (no fittings); IP44 items as rows of their own.
- Protection per Meter, taken straight from the protection suggestion: main switch, SPD, RCDs, MCBs, RCBOs and Impulse relays, by rating and poles.
- Drill points per kind (ceiling, partition wall, exterior wall; no floor in v1) with their drill size, the outer Ø of the Conduit through the hole + 10 mm ("Ceiling, Ø 35 drill × 6").

**3. Segments and Conduit**

Every stretch of route where the same cables lie together is a numbered **Segment** (`#1`, `#2`…, unique in the project, lowest Level first; within a Level the attic first, then the board outwards in Feeder / Hub link order). A Segment ends wherever a cable joins or leaves, and every Segment gets a row, one-cable ones too (attic run, Crossing, Drop, Wall zone, Device stub, Ceiling run). A row shows a place name, its length, its cables (`4 × 3×2.5 + 2 × 3×1.5`), its Conduit and fill; opening it shows the calculation. The numbers follow from the geometry, and a re-route may renumber them. **Show on plan** (2D + 3D) picks the run in the Plan tab, with a Back to BOM pill.

The smallest catalog Conduit whose **Fill ratio** stays within the limit is suggested per Segment (limits 53 / 31 / 40 % by cable count, editable per project; Single cores count as round wires). Adjacent Segments of the same size merge into one Conduit piece; over the largest size the tool uses the fewest Conduits first, then the smallest size for that count ("2 × 40, fill 38 %"). The grade follows the place: attic Segments, Crossings and Ceiling runs get MÜ I (medium; Project settings → BOM may choose MÜ II there, [#238](https://github.com/hawle/Wirepath/issues/238)); Drops, Wall zones and Device stubs get MÜ II (light), or MÜ III (very light) if the project says so. The grade is a quiet label: there are no Conduit objects and no Conduit Warnings. The BOM leads with metres per diameter, then Conduit waste (10 %), sticks (`ceil(m / sold length)`) and the Segment count; no bends or clamps in v1. Method: [`docs/reference/conduit-fill.md`](reference/conduit-fill.md); sizes: [`docs/research/mu-conduit-sizes.md`](research/mu-conduit-sizes.md). Fill uses the Conduit's inner Ø and each cable's outer Ø. The suggestion is advisory; the user decides on site.

**Export:** an Export CSV dialog with a preview of each file. One file (`bom.csv`: Section, Item, Spec, Qty, Unit, Note) or a zip of four (`bom.csv`, the cut list `pieces.csv`, `segments.csv`, `joints.csv`); comma + decimal point or semicolon + decimal comma; UTF-8 with a byte order mark so Excel on a Hungarian system opens it. **Print** shows an A4 preview and prints from the browser: the shopping list (with ☐), the parts and Segments table, a plan per Level with every Segment number and the cut list; checkboxes turn the plan, the cut list and a "Joints per box" page on or off.

**Determinism:** the BOM comes out the same when computed twice or from shuffled input: parts exact, metres within ±5 %.

## Catalog

Generic types only. Per type:

- Devices: allowed mounts, default height above floor (wall mounts), default design load, continuous, IP rating, dedicated, direct, ending, gang count. Shown in 2D with DIN EN 60617-11 installation plan symbols, drawn by Wirepath (`verify`).
- Openings: kind (door or window), width, height, sill, hinge, swing. Defaults include Door 90 (900×2100, sill 0), Window 120 (1200×1200, sill 900), Patio door (window, 900×2100, sill 0) and Passage (door, hinge none).
- Cables: trade name (`MBCu (NYM-J) 3×1.5`, `MCu 1.5`), cores, cross-section, outer diameter, sold length (100 m rings) and core colours per role. The default Sheathed set is 3×1.5, 5×1.5, 7×1.5, 3×2.5, 5×2.5, 7×2.5, 3×4 and 5×4 (no 4-core), with Single cores for 1.5, 2.5 and 4 mm².
- Conduits: rigid only (no corrugated); nominal size, inner and outer diameter, duty (MÜ III very light 2.5 m sticks, MÜ II light and MÜ I medium 3 m sticks) and sold length.
- Device additions in Milestone 5: AC unit and Boiler; a type may set its breaker curve.

All values are editable defaults; outer and inner diameters vary by manufacturer.

## UI views

All views show the same **Working state**. A change in one view updates all the others.

| View | Purpose | Key functions |
| --- | --- | --- |
| 2D plan editor | Build the building and place devices | Draw walls, openings, rooms (with room type); trace over an image; set levels; place devices and boxes; draw trunk, avoid and keep-out areas |
| 3D view | Check the real routes (Milestones 4–5) | Translucent walls and ceilings, attic visible; colour per Circuit; Room junction boxes as amber cubes; click a run, Drill point, Crossing or box for its cable list; drag runs (Waypoints) and boxes; Isolate, Show Levels up to …, Routes and Roof toggles; Route summary; Re-optimize. **Milestone 3 shipped the view-only subset** (every Level at its elevation, Walls with Openings cut in, floor slabs, devices as boxes with their symbol, room floors, the roof, the attic areas, see-through Walls and upper slabs, click to select). Milestone 4 adds routes, Circuit colours and drag and pin; the layout is below |
| Circuits page | Check and change circuits and their protection | A board strip per Meter and Circuit cards with devices, MCB / RCD / phase chips, kW, Outlets, routed length and voltage drop ΔU; drag devices and Circuits between cards and RCDs; a docked Inspector (replaces the Milestone 4 Circuits and Circuit diagram tabs) |
| BOM | Order materials | A main tab from Milestone 5, one page like the printout: totals, cables (pieces with their Conductors), conduit, boxes and devices, Joints (Totals / Per box / Per Circuit), protection, Drill points, Segments (#1, #2…) with Show on plan; CSV export (one file or a zip with the cut list, Segments and Joints; comma or semicolon) and an A4 print |
| Warnings list | Fix problems | A top-bar Warnings (n) button on every tab, red with a Safety Warning, opens the list in the right drawer: Safety Warnings first, then the rest by kind, each row with its fixes; a row selects its objects and switches to the screen that shows them; a Confirm rules banner for Unverified rules. The status bar's Warnings count and popover go in Milestone 5 |
| Snapshots | Experiment safely | Save a named snapshot; list with parents (e.g. "v21 ← v12"); restore into the working state |

**Layout (Milestone 4, replaces the Milestone 3 2D / 3D toggles, Alt+2 / Alt+3, the 3D rail and the fixed Inspector column; no setting brings them back):**

- **Main tabs:** Plan | Circuits. Each gets a whole page. (Milestone 5 merges the Circuit diagram into the Circuits page and adds a BOM tab: Plan | Circuits | BOM. Its top bar also gets the Warnings (n) button; the status bar's Warnings count and popover are removed, and one Project settings dialog with sections Supply (Meters), Rules, BOM and Routing grows from today's Routing settings dialog.)
- **Top bar:** Plan | Both | 3D beside the tabs (Both keeps the Milestone 3 draggable divider, 2D on the left), then the Route summary and Re-optimize while Routes is on. The tool rail stays in every layout; arming a drawing tool while only 3D shows brings the plan back.
- **Bottom drawer** (vaul, via shadcn's Drawer with snap points; the only Radix-based component): peeks at 48 px above the status bar with the Routes, Roof and Isolate toggles, Show Levels up to … and a line like "Circuits ●●● all 21 shown"; opens to the **Circuit legend**, three columns (Lights | Sockets | Appliances), one row per Circuit with code, name and cable count (click hides or shows, double-click shows only it, hover lights up its cables). Routes and Roof are independent; the roof is off the first time a plan opens in a session.
- **Inspector:** a drawer from the right that takes its own column at the right of the stage while it is open (the plan never sits under it). It starts closed, so the plan has the full width. It opens when something is selected, a route is clicked or a drawing tool is armed, and from the **Inspector** button in the top bar, which shows the idle sections (Level, Underlay, Roof) with nothing selected. It closes with × or a swipe; Esc stays with the tools.
- **3D camera row:** ISO ▾ / Top / Front. ISO is a split button with a menu of SW / SE / NE / NW (plan north up) and repeats the last one chosen.
- **Isolate** replaces Frame: it focuses the selected room (or the selected device's room): a veil in 2D, camera framing and fade in 3D, cables included. Isolate → **Supply path** (the default for a selected device) lights the Feeder, the Hub links through each box, the chain to the device and, for a light, its switch cables; the Inspector lists it in order ("Supply path", then "Main board → Light · Living · 6 cables · 44.0 m" and one row per cable; Show all ends it). Everything else fades, in 2D and 3D. A ▴ menu beside Isolate picks Supply path or Room for a selected device. Supply path is disabled, with a tooltip, while Routes is off, and Routes going off ends it.
- **Routes layer:** drawn in the 2D editor and the 3D scene from the saved Routes plus derived Drill points and Crossings, each cable in its Circuit's colour (one shared palette), side by side where cables share a run; attic runs solid, wall-zone runs dashed, Drill points as rings, Crossings as amber bands labelled "Crossing · N". Cables are clickable only with the Select tool; a click takes, in order: a device, a Room junction box, a Drill point, an Opening, a corner (Wall end), a Crossing, a run (with every cable on it), a Wall face, a room. Picking on the Routes layer clears the selection; the Inspector heads it like "Attic run · 1.9 m · 1 cable here" and lists one row per cable (Circuit code, kind, from → to, length in metres); a row click isolates that cable, hovering a row lights it, and everything not picked fades. Back, Esc, a click on empty plan, a selection or another tool ends the pick. The straight box-to-box Circuit lines are hidden while Routes is on.
- **Circuits tab (Milestone 4):** cards in three columns (Lights | Sockets | Appliances; one-device Circuits as rows in one Appliances card ending with a Not on a circuit card); create a Circuit and drag a device's symbol between cards (locks it); a Circuit edit dialog (header, map with straight box-to-box lines, checkbox list by room, Switch links tab). **Circuit diagram tab (Milestone 4):** an outline tree of Feeder, boxes in order, chains and devices, with a docked inspector for the box.
- **Circuits page (Milestone 5, [#233](https://github.com/hawle/Wirepath/issues/233)):** one page for both. On top, a board strip per Meter: main switch, SPD, then each RCD (and RCBO / No RCD when used) as a bracket of Circuit chips (code, MCB, phase, kW), with phase bars against the main fuse; dragging a chip to another bracket or Meter moves the Circuit and locks its RCD or Meter. Below, a grid of Circuit cards in sections by **Group by Board | Kind** (Board by default: Meter → RCD; Kind: Lights / Sockets / Appliances; the first Circuits-page ticket has Kind only). Each card keeps its rooms with draggable device symbols (drop one on another card to move and lock it) and adds MCB / RCD / phase chips (dropdowns), kW, Outlets x / 6, routed length, ΔU (amber over the Circuit's own limit) and its Warnings with fixes; in Board grouping a card's header drags onto another RCD, RCBO or Meter. A docked Inspector: a Circuit's Warnings with fixes, Meter / 30 mA / Breaker / Phase with a lock each and Unlock all, assessed load, Outlets, routed length to the farthest device, voltage drop with its formula, its wiring (boxes in order), Edit devices and name, and Switch links; a box's contents, Switch links, place on the plan, Move up / down and Remove box for one placed by hand (the old diagram inspector); a Meter's phases and its BOM parts. Joints and Conductors show only in the BOM. A locked field shows a closed padlock; in the Inspector an open padlock locks the current value. A **Warnings list** button ("Warnings (n)", red with a Safety Warning) is in the top bar on every tab.
- 3D help text: "3D view: drag orbits, right-drag or Shift-drag pans, scroll zooms. Click a run to edit its route; drawing is in 2D."

Panel layout and camera last for the session and are not saved in the project. Drawing stays in 2D; route and box editing work in 2D and 3D.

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
4. **Routing:** the new layout (main tabs, Plan | Both | 3D, bottom drawer with Circuit legend, Inspector drawer, Isolate); cable topology (Circuits, switch links, Room junction boxes, order, cables by kind and endpoints) with the Circuits and Circuit diagram tabs; the two-stage router in a Web Worker, steered by attic areas, Drops, wall zones and Device stubs, with Ceiling runs and stacked-wall Drops for two Levels; incremental re-route, Re-optimize and the Route summary; Routes in 2D and 3D coloured by Circuit; drag and pin (Waypoints, boxes). Schema: Route, Segment, Waypoint, Box ids, pinned Circuit order, no `dismissedCrossings` (Milestone 5 renames pinned → locked and the saved Segment → Route leg). Acceptance: four re-traced houses route end to end.
5. **Wiring, BOM and circuits** (PRD [#256](https://github.com/hawle/Wirepath/issues/256); map [#226](https://github.com/hawle/Wirepath/issues/226)): cable types and core roles (Sheathed cable or Single cores, Spare cores, overflow), Conductors with colours, Joints and derived boxes, Wago counts; a BOM tab with pieces, slack and waste, Conduit per numbered Segment, boxes and devices, Joints, protection per Meter, Drill points, CSV export and A4 print; circuit splitting by Outlets and load, load model, Meters, phases, voltage drop; the eight rule checks plus the wiring and RCD Warnings, with Suggested fixes, Safety Warnings, Unverified rules and a top-bar Warnings list; protection suggestion (MCB, RCD groups or RCBOs, main switch, SPD) on one Circuits page that replaces the Circuits and Circuit diagram tabs; one Project settings dialog; renames pinned → locked and saved Segment → Route leg. Acceptance: five houses (the sample house, fp-01 to fp-03 and the user's own NBY) each with an exact Warning list and a deterministic BOM. fp-02's Load over breaker is raised by a user Circuit with four Kitchen sockets that the oven and the dishwasher (Dedicated and Direct unticked) are dragged onto: a dedicated Circuit's device cannot be dragged, and the oven alone on the sockets Circuit fits its breaker. This merges the old Milestones 5 and 6 and keeps the protection suggestion of the dropped board-layout milestone; the board layout itself is out.
6. **Light suggestion:** where to put lights, from the house's orientation, daylight through window Openings and typical daytime light levels; a heatmap view.
7. **Wi-Fi and Ethernet:** Wi-Fi router placement from signal strength; Ethernet cables routed alongside the electric cables; RJ45 sockets next to wall sockets; a heatmap view.

After Milestone 7 the user tests v1 on their own house; what that turns up becomes a new milestone.

**v1.1:** automatic wall detection and room suggestion from clean CAD/PDF plan images (deterministic image processing).
