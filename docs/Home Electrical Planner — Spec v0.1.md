# Home Electrical Planner — Spec v0.1

Nov 29, 2026 · @Hawle

## Goal and scope

The tool turns a floorplan and a device layout into a complete house wiring plan, with real 3D cable routes and an exact bill of materials. Other tools draw straight lines from switch to light. This tool routes each cable through walls, ceilings and the attic, the way it is really installed.

**User:** a homeowner with strong electrical knowledge. The user plans everything from the main distribution board to every end point.

**In scope (v1):**

- Floorplan: draw in the app, or trace over an image. Walls, doors, windows, rooms, floor height, the level above (attic).
- Devices: board, sockets, switches, lights, junction boxes, appliances (TV, AC, oven and others). Generic catalog.
- Automatic circuit proposal, RCD groups, 1-phase or 3-phase supply, DIN rail layout proposal.
- Conductor-level wiring model with real 3D routes.
- Rule checks with warnings, based on Hungarian practice and DIN 18015 installation zones.
- Bill of materials: cable meters per type, boxes, Wago connectors, cable lists per route segment.
- New build and renovation.

**Out of scope (v1):**

- AI inside the tool. The tool is deterministic.
- Meter-to-board feeder, sub-boards.
- Floor and slab routes.
- Conduit fill calculation. The tool shows the cables per segment, and the user sizes the conduits.
- Real product catalogs and article numbers.
- As-built versions. The plan is the only document.
- Multi-user use, cloud hosting.

## Architecture and stack

The tool is a pure browser app in TypeScript, with no server. It runs locally and saves one JSON file per project.

| Part | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript everywhere | One language for UI, engine and tests |
| UI | Static SPA (framework open: React or Svelte) | Runs from a local folder or a static host |
| 2D editor | SVG or Canvas | Floorplan drawing and tracing |
| 3D view | three.js | Native in the browser, good line and transparency support |
| Engine | Separate TS package with no UI code | Routing, rules and BOM are testable and usable from a CLI later |
| Heavy work | Web Worker | Routing does not block the UI |
| Storage | One JSON file per project, with a versioned schema | Diffable, works with git, easy backup |
| File access | File System Access API, with a download/upload fallback | Open and save directly on disk |
| License | GPL-3.0 | Changes stay open |

Postgres is not used. If a database becomes necessary (search across many projects), use SQLite or IndexedDB first.

**Engine rule:** routing, cable sizing, rule checks and the BOM are pure functions: same input, same output. Each has unit tests with fixed sample projects.

## Data model

The model works at conductor level: every L, N and PE conductor and every joint is an object. Without this level, the Wago count is a guess.

| Entity | Key fields | Notes |
| --- | --- | --- |
| Project | schemaVersion, supply (phases, main fuse A), defaults, ruleSet | Defaults: wall zones, slack, cost weights |
| Level | name, elevation, height, kind (floor or attic) | The attic is a level where cables may run |
| Space | polygon, levelId, kind (room or attic or trunk area), boxesAllowed, wallZoneMode | boxesAllowed = false for the attic |
| Wall | polyline, thickness, height, material | material default "brick"; kept for later |
| Opening | wallId, kind (door or window), offset, width, height, sill | Blocks routes and drill points |
| Device | type, position (x, y, z), spaceId, mount (wall or ceiling) | Socket, switch, light, appliance, board |
| Box | type (device, junction, deep), position, spaceId | Deep box when it holds Wagos |
| Circuit | id, breaker (type, A, poles), rcdGroup, phase, devices | Proposed by the tool, editable |
| Cable | type (e.g. NYM-J 3×2.5), cores, from, to, circuitId, route | Any number of cores (3, 5, ...) |
| Conductor | cableId, role (L, N, PE, switched L), csa mm² | One per core |
| Joint | boxId, conductors, connector (Wago 2-, 3-, 5-way) | Counted in the BOM |
| Route | ordered list of segments | Owned by one cable |
| Segment | path (3D polyline), kind (attic trunk, drop, wall zone), trunkId | Shared segments give the conduit cable lists |
| Warning | ruleId, severity, objectIds, message | Never blocks a change |

All IDs are stable strings, so the JSON diffs stay readable.

## Wiring model

The house uses a "room hub" model. Cables cross the attic in a star pattern, and all joints are in the room junction box.

&#91;embedded content: wiring hierarchy · board, room hub, devices\]

The dashed line is the ceiling light route: up the wall from the room box, through the attic, and down to the light.

**Rules**

- **Feeder:** one cable per circuit from the board to the room junction box, through the attic trunks.
- **Heavy loads:** a direct cable from the board to the device, with no room box.
- **Sockets:** loop-through, socket to socket, ending at the room junction box. Behind each mid-chain socket, Wago joints connect the incoming cable, the outgoing cable and a short lead to the socket. This needs a deep box.
- **Lights and switches:** the joints are in the room junction box. Two-way and intermediate switching are options. The details are an open topic.
- **Attic:** cables are allowed, boxes are not. Cables lie above the insulation, in conduits used only to organize them.

## Routing model

Routing runs in two stages on a 3D graph. Each stage obeys hard constraints and minimizes a weighted cost.

**Stages**

1. **Trunk level:** board → room junction box (one feeder per circuit), and board → direct heavy loads. The route goes through the trunk areas that the user draws in the attic.
2. **Room level:** room junction box → devices. The route goes through the wall zones, and through the attic for ceiling lights.

**Routing graph**

- Nodes: device and box positions, drill points through the ceiling, trunk area corners and junctions, wall zone corners.
- Edges: allowed straight runs (inside a trunk area, along a wall zone, vertical drops).
- The router uses a shortest path search (A\* or Dijkstra) on edge costs. To get shared trunks, cables are routed in sequence, and edges that already carry cables get a lower cost.

**Hard constraints**

- Cables run only in allowed spaces: trunk areas, the attic, wall zones.
- No boxes where boxesAllowed = false (the attic).
- Drops go down in vertical zones only. No route crosses an opening.

**Cost weights (defaults, editable per stage)**

| Rank | Trunk level | Room level |
| --- | --- | --- |
| 1 | Most cables in shared trunks | Shortest length |
| 2 | Fewest drill holes | Fewest drill holes |
| 3 | Shortest length | Fewest bends |
| 4 | Fewest bends | Shared trunks |

**Drops:** by default a drop is straight above its device. The router can merge drops onto a shared drill point when that gives a lower cost.

**Wall zones:** a project default with a per-room override. The modes are: vertical only, + upper horizontal zone, + lower horizontal zone. The zone sizes come from DIN 18015-3: horizontal 15–45 cm below the ceiling and above the floor, vertical 10–30 cm beside openings and corners.

**User control:** the user draws the trunk areas, the tool proposes the routes, and the user can drag and pin any segment. A pinned segment is kept on re-route.

## Circuits and board

The tool proposes the circuits, the RCD groups and the DIN rail layout. The user can change all of them.

**Circuit proposal**

- The tool groups devices by room and type: lights, sockets, dedicated loads.
- Limits per circuit (e.g. max. sockets) come from the rule set. They are open topics.
- Heavy loads (oven, cooktop, AC, boiler, heat pump) get their own circuit with a direct cable.
- Default protection: sockets B16 + 2.5 mm², lights B10 + 1.5 mm². These are editable defaults, checked by the validator.

**Supply and phases**

- Project setting: 1-phase or 3-phase, plus the main fuse rating.
- 3-phase: the tool assigns phases to balance the load, and warns when one phase is overloaded.
- 3-phase devices get 5-core cables and 3-pole protection.

**RCD groups:** the tool proposes a grouping (RCD per group, or RCBO per circuit). The user can change it.

**Board:** only the main board is in the plan, as a device with a position. The tool outputs a proposed DIN rail layout (rows, modules, order) and a module list. The user rebuilds it in Schneider eDesign by hand, because there is no known import format.

## Rules and validation

The tool warns about rule violations, but it never blocks a change. Each change starts a new full check.

**Rule set**

- A rule set is data (JSON), not code. One rule = id, scope, check function name, parameters, message, source reference.
- v1 rule set: "HU default". It is based on Hungarian practice (MSZ HD 60364 series), with the DIN 18015-3 installation zones, because Hungarian rules do not define the zones as precisely.
- A second rule set (pure DIN 18015) is possible later, with the same mechanism.

**Checks in v1**

- Breaker rating vs. cable cross-section.
- Voltage drop per circuit, from the routed length.
- Derating when cables are bundled in a trunk segment or laid in insulation.
- Terminal capacity: e.g. a socket must accept 2 × 2.5 mm² when it is in a loop.
- Junction box in a space where boxes are not allowed.
- Route outside an allowed zone, or through an opening.
- Phase load balance and total load vs. the main fuse.

Each warning links to the objects involved and shows them in 2D and 3D. The exact limits per check are open topics.

## Bill of materials

The BOM is computed from the model, never typed by hand. It has three parts.

**1. Cable totals per type**

Length per cable = routed length + slack at each end + waste factor. Defaults (editable per project):

| Item | Default |
| --- | --- |
| Slack at each box end | 20 cm |
| Slack at the board end | 1 m |
| Waste factor | 10% (open: confirm) |

Loop-through sockets: one cable piece per hop, with slack at both ends.

**2. Parts count**

- Boxes by type: device box, deep box (when it holds Wagos), junction box.
- Wago connectors by size (2-, 3-, 5-way), counted from the joints. Example: a mid-chain socket has 3 conductors (L, N, PE) × (in + out + lead to the socket), so 3 × 3-way Wago. The last socket in a chain connects straight to its terminals by default.
- Devices, breakers, RCDs, from the circuit and board model.
- Ceiling drill holes, counted per drop point.

**3. Cable list per route segment**

For each trunk or drop segment: the segment length and the list of cables in it (count × type). The user uses this list to choose conduits. The tool does not calculate conduit fill.

**Export:** CSV and a printable page.

## UI views

All views show the same model. A change in one view updates all the others.

| View | Purpose | Key functions |
| --- | --- | --- |
| 2D plan editor | Build the building and place devices | Draw walls, openings, rooms; trace over an image; set levels; place devices and boxes; draw attic trunk areas |
| 3D view | Check the real routes | See-through walls and ceilings, attic visible; color per circuit; click a segment to see its cable list; drag and pin segments; filter by circuit or level |
| Circuit list | Check and change circuits | Devices per circuit, breaker, RCD group, phase, load, length, voltage drop; drag devices between circuits |
| Board layout | Prepare eDesign input | Proposed DIN rail rows and modules; printable |
| BOM | Order materials | Cable totals, parts count, segment cable lists; CSV export |
| Warnings panel | Fix problems | List of all warnings; click to show the objects in 2D and 3D |

The 3D target look is the PlanElec landing page scene: a translucent house, with color-coded cables that follow the real paths.

## Open topics and milestones

**Open topics (to grill later)**

- [ ] Lighting wiring details: switch-to-light conductors, two-way and intermediate switching
- [ ] Socket limits per circuit
- [ ] Cable sizing and voltage drop limits
- [ ] Exact Hungarian rule set (MSZ HD 60364 parts to encode)
- [ ] Waste factor for cables
- [ ] Last socket in a chain: terminals or Wago (default: terminals)
- [ ] UI framework: React or Svelte
- [ ] Project name

**Suggested milestones**

Each milestone ends with something you can use on your own house.

1. **Engine core:** data model, JSON schema, sample project. Unit tests only, no UI.
2. **2D editor:** levels, walls, openings, rooms, image tracing, device placement. Save and open files.
3. **3D view:** the building model with translucent walls, devices and the attic.
4. **Routing:** trunk areas, routing graph, two-stage router, shared trunks, drops. Routes shown in 3D.
5. **Wiring and BOM:** conductors, joints, Wago count, slack, cable totals, segment cable lists.
6. **Circuits and rules:** circuit proposal, RCD groups, phases, validator, warnings panel.
7. **Board layout:** DIN rail proposal and print view.
