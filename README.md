<img src="packages/app/public/favicon.svg" alt="Wirepath logo" width="96">

# Wirepath

Wirepath plans the electrical wiring of a house in your browser: it routes every cable through the walls, ceilings and attic, and tells you exactly what to buy.

[![License: GPL-3.0](https://img.shields.io/github/license/hawle/Wirepath)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/hawle/Wirepath?include_prereleases)](https://github.com/hawle/Wirepath/releases)

![The sample house in Wirepath: the floor plan with the cable routes coloured by circuit, beside the same routes in 3D through the attic and down the walls](docs/screenshots/hero.png)

## Why Wirepath

Most home electrical planners draw a straight line from a switch to its light. That shows which switch works which light, but not where the cable goes, how long it is, or which holes you have to drill.

Wirepath works out the real path. You trace the house over a floor plan image and place the devices. Wirepath then proposes the circuits and junction boxes, routes each cable through the attic, down through the ceiling and along the walls, picks each cable's type, suggests breakers and RCDs, checks the plan against wiring rules, and lists every metre of cable, every piece of conduit and every box in a bill of materials.

It is made for a homeowner with real electrical knowledge who plans a whole house, from the main board to every socket and light. The defaults follow Hungarian practice: MBCu (NYM-J) cable, MÜ conduit, rules from the MSZ HD 60364 series, and the DIN 18015-3 installation zones for where cables may run in a wall. The interface is in English.

Wirepath runs entirely in your browser. There is no server and no account, and your project stays on your computer.

> [!WARNING]
> Wirepath is a planning aid. It does not replace a licensed electrician, the wiring regulations where you live, or your grid operator's requirements. Some of its rules are marked **Unverified** because their sources have not yet been checked against the standard. Have every plan checked, and the installation done and tested, by a qualified electrician. Wirepath comes with no warranty; see the [license](LICENSE).

## What it does

Bold words are the names the app uses. The domain terms among them are defined in the [glossary](CONTEXT.md).

### 1. Draw the house

![Tracing over a floor plan image: the outer and some inner walls traced, three bedrooms made, a Wall pair in progress snapped to the image edge, and the walls already standing in 3D](docs/screenshots/trace.png)

- Load a floor plan image (PNG, JPEG or WebP) as the **Underlay** and calibrate it: drag along an edge you know and type its real length. A second **Check measurement** tells you how far off the scale is.
- Trace **Wall faces**, the lines along each visible side of a wall. Wirepath pairs faces 5 to 70 cm apart into a **Wall** and measures its thickness. Snapping, typed lengths and mm, cm or m units help you trace exactly.
- Make rooms by clicking inside closed walls, or draw a rectangle room in one step. Split open-plan rooms with a **Room divider**. Each room has a **Room type** (kitchen, bathroom, bedroom and so on), which decides its circuits and rule checks.
- Place doors and windows (**Openings**) from a catalog, with their hinge and swing.
- Add storeys (**Levels**) with their ceiling height and floor thickness. An **Alignment point** lines up each floor's image with the ground floor's.
- The top Level gets a roof on its own: a 35° gable over the outer walls, which you can change to another pitch or a flat roof. The attic is shaded by **Headroom** (no access, crawl, walk).
- Draw attic areas that steer the cables: **Trunk areas** where cables should run together, **Avoid areas** they cross only when there is no other way, and **Keep-out areas** they never enter (a chimney, a hatch).
- Check the building in 3D next to the plan (**Plan | Both | 3D**), with see-through walls, every storey, the roof and the attic.
- Undo and redo, keyboard shortcuts (press `?` for the list), and light and dark themes.

![A two-storey house in 3D: both Levels, the roof over the top one, and the cables running in the attic and down between the storeys](docs/screenshots/two-storey-3d.png)

### 2. Place devices

- A catalog with the main board, ceiling and wall lights, sockets, switches, and appliances: a 3-phase cooktop, oven, dishwasher, washing machine, AC unit and boiler.
- Where you click sets the mount: on an inner wall a wall device at its height, on an outer wall an outdoor device, inside a room a ceiling device. Ceiling devices snap to the room's centre and to its ½, ⅓, ⅔, ¼ and ¾ lines.
- Set each device's gangs, **Design load** (the watts the checks assume), IP rating, and, for an appliance, whether it gets its own circuit, its own cable straight from the board, and a socket or a hardwired connection.
- Devices placed next to each other on a wall form a **Device group**, one frame side by side or stacked, for example a switch above a socket.
- **Switch links**: select a switch to see the lights it turns on, and link or unlink lights by clicking them on the plan or in 3D. Two switches on one light make it two-way. **Add switch** puts a switch beside a room's door in one click.

### 3. Route the cables

![Cable routes in 3D: an attic run in a Trunk area picked, its five cables shown on their whole paths through the attic and the ceiling, and listed under Cables here in the Inspector](docs/screenshots/routes-3d.png)

- Wiring is room-hub: each room gets a **Room junction box**, proposed above its door. A **Feeder** cable runs from the main board to the first box of a circuit, and **Hub links** run on from box to box.
- A router, running in the background, lays each cable through the attic, the ceilings and the **Wall zones** (the bands of wall where DIN 18015-3 lets cables run), and picks the cheapest path. Each hole through a ceiling or a wall is a **Drill point**. In a house with two storeys, cables also run down walls that stand on each other and across the ceiling of the lower floor.
- Routing keeps up as you draw: an edit re-routes only the cables it touches. **Re-optimize** reworks the whole house and shows the result beside the current one, for you to accept or discard. The **Route summary** shows the total cable length, the number of Drill points and how much attic cable lies in Trunk areas.
- Routes show in 2D and 3D, coloured by circuit. Click a run to list the cables in it. Drag a run to move it (it gets a **Waypoint**), or drag a box or a Drill point, in 2D or in 3D.
- **Isolate** one room, or one device's **Supply path**: every cable it needs, from the board through its boxes to the device and its switches.
- In the routing settings you set how cable length is traded against Drill points, bends and attic areas.

![The Supply path of the ceiling light in Bedroom 1: the Feeder from the main board, the room's box, the light and its switch cable, in 2D and 3D with the rest faded](docs/screenshots/supply-path.png)

### 4. Circuits and protection

![The Circuits page: the board strip with the breakers, RCD groups and phase loads, the circuit cards, and the Inspector with the kitchen sockets' protection, load, routed length and voltage drop formula](docs/screenshots/circuits.png)

- Circuits are proposed from your devices by room type (lights on B10 and 1.5 mm², sockets on B16 and 2.5 mm² by default), and split when a circuit has too many outlets or too much load.
- Each cable gets the cable type with the fewest cores that carries its conductors, for example MBCu (NYM-J) 5×1.5. Every core has its role and its colour; unused ones are **Spare cores**. You can lay a cable as single cores in conduit instead. When a run needs more cores than the largest cable has, Wirepath lays parallel cables and warns.
- Wirepath works out the **Joints** in each box, with the size of each Wago connector, and the boxes the devices need.
- The protection suggestion: a breaker (MCB) per circuit, 30 mA type A RCD groups or an RCBO per circuit, phases balanced, and the voltage drop of each circuit from its routed length, with the formula shown.
- **Meters**: the main supply plus, if you have them, a night-tariff, H-tariff or other Meter, each with its own phases, main fuse, main switch and surge protection.
- All of it is on one **Circuits page**: a board strip per Meter and a card per circuit. Every proposal stays editable. What you change is **Locked** (a closed padlock) and kept when Wirepath proposes again. A choice that breaks a rule is kept too, and raises a Warning.

### 5. Check the Warnings

![The Warnings list with red Safety Warnings, Main fuse exceeded and IP rating too low with a Set IP44 fix each, beside the plan with the bathroom ceiling light selected](docs/screenshots/warnings.png)

- The **Warnings** button in the top bar opens one list of every problem in the project. Picking a Warning selects the objects it is about.
- The checks include: breaker too big for the cable, missing 30 mA RCD, main fuse exceeded, phase imbalance, voltage drop, load over the breaker, too many outlets on a circuit, IP rating too low for the room, cable core overflow, a switch on two circuits, no route found, and drawing problems such as a room that is not enclosed.
- **Safety Warnings** show in red. A Warning offers up to two **Suggested fixes** you apply in one click, for example *Use 2.5 mm²* or *Rebalance phases*.
- The numbers behind the checks (diversity factors, outlet limit, voltage drop limits and more) can be changed per project. Rules marked **Unverified** stay marked until you confirm them.

### 6. Bill of materials and export

![The BOM tab: the totals, one cable type opened to its pieces with route, slack and waste and their Segment numbers, and the conduit per diameter in sticks](docs/screenshots/bom.png)

- The **BOM** tab lists, from the current routes:
  - each cable piece with its slack and waste, the metres per cable type, and how many rings to buy
  - conduit per numbered **Segment** (a stretch where the same cables lie together), sized by how full it is, in sticks
  - boxes, devices and frames
  - Joints and Wago connectors per box
  - the protection parts per Meter
  - the Drill points with their drill size
- **Show on plan** jumps from a row to its place on the plan.
- **Print** an A4 copy: shopping list, Segments, a cut list of cable pieces, Joints per box, and plan pages with the Segment numbers.
- **Export CSV** as one file or a zip of four, with commas, or semicolons for a spreadsheet that uses decimal commas.

### What it does not do

Wirepath plans one house with one main board. It does not plan the supply cable from the meter to the board, sub-boards, the layout of the DIN rail in the board, cables in floors or slabs, or derating for bundled cables. Its catalog is generic: there are no real products or article numbers.

## Status and roadmap

Wirepath is a pre-release. Milestones 1 to 5 are done: the engine, the 2D editor, the 3D view, routing, and wiring with circuits and the BOM. The latest release is [v0.5.1](https://github.com/hawle/Wirepath/releases/tag/v0.5.1); every release and what it changed is on the [Releases page](https://github.com/hawle/Wirepath/releases). Before 1.0 the project format can still change between releases.

Next:

- **Milestone 6:** saved views, and light suggestion: a daylight heatmap and how many lights each room needs.
- **Milestone 7:** Wi-Fi and Ethernet, with other low-voltage cables and empty conduits.
- **Milestone 8:** on site: wall sheets, board and junction box labels, an offline hosted app, and a verification sheet.
- **v1:** a test on a real house, planned and wired from start to finish with Wirepath.
- **Milestone 9:** the plot and after the build: outdoor trenches and the supply cable, a site mode, and DXF import and export.
- **Milestone 10:** roof and attic: roofs for any house outline, and devices and routes inside the attic.
- **Automatic wall detection:** walls and rooms proposed from the floor plan image.

The [spec](docs/spec.md) describes everything that is built and the roadmap in detail.

## Getting started

There is no hosted version. You run Wirepath on your own computer.

Requirements: [Node.js](https://nodejs.org/) 24 or newer, [pnpm](https://pnpm.io/) 10, and Chrome or Edge (see [How a project is stored](#how-a-project-is-stored) for other browsers).

```sh
git clone https://github.com/hawle/Wirepath.git
cd Wirepath
pnpm install
pnpm dev
```

Then open <http://localhost:5173>. If pnpm is not installed, put `npx -y pnpm@10.18.0` in front of each `pnpm` command, for example `npx -y pnpm@10.18.0 install`.

On the start screen:

- **New project → From the sample house** opens a one-storey house that is already drawn, with its devices and attic areas. Wirepath routes it as it opens, so you can look at the routes, the Circuits page and the BOM right away.
- **New project → Empty** starts your own house with one empty ground floor. Open the Inspector to load the floor plan image, then use the Calibrate tool.
- **Open project** opens a project folder or a `.zip` you saved before.

## How a project is stored

A project is a folder of plain files:

```
plan.json            the plan you are working on
<image files>        the floor plan images under the Levels
snapshots/           Snapshots, each a full copy of plan.json
```

- **Folder project** (Chrome and Edge, which have the File System Access API): Wirepath saves into the folder as you work. If another program changes `plan.json`, Wirepath pauses saving and asks which version to keep.
- **Zip project** (any browser): the project lives in the browser tab. **Download .zip** (or Ctrl+S / Cmd+S) saves it, and **Open project → Open .zip** opens it again. **Save to folder…** turns it into a folder project.
- **Recovery copy:** unsaved work is also kept in the browser. After a reload or a crash, the start screen offers to restore it, save it to a folder, download it as a `.zip`, or discard it.
- **Snapshots** are named, read-only copies of the whole plan. Restoring one first keeps your current work as a Snapshot, so restoring never loses work.

`plan.json` is checked against the schema when it opens. Its JSON Schema is in [`packages/engine/schema/plan.schema.json`](packages/engine/schema/plan.schema.json).

## Development

Wirepath is a TypeScript monorepo managed with pnpm.

| Path | What it is |
| --- | --- |
| `packages/engine` | The engine, pure TypeScript with no DOM: the plan and its edits, derived Walls and rooms, the router, wiring, protection, rule checks and the BOM. Its zod schema is the single source for the types, load-time validation and the generated JSON Schema in `packages/engine/schema/`. |
| `packages/app` | The browser app: Vite, React, Zustand and shadcn/ui on Tailwind. The 2D plan is plain SVG, the 3D view is react-three-fiber, and the router runs in a Web Worker. |
| `packages/app/e2e` | End-to-end tests (Playwright), including traced test houses. |
| `docs/` | The [spec](docs/spec.md), [architecture decisions](docs/adr/), reference tables, research notes and [conventions for coding agents](docs/agents/). |
| `CONTEXT.md` | The [glossary](CONTEXT.md): the domain terms used in code, issues and docs. |

### Commands

Run them from the repository root.

| Command | What it does |
| --- | --- |
| `pnpm install` | Install the dependencies. |
| `pnpm dev` | Start the app on <http://localhost:5173>. |
| `pnpm test` | Unit and component tests (Vitest) in both packages. |
| `pnpm typecheck` | Type-check both packages. |
| `pnpm format` | Format every file with Prettier. `pnpm format:check` only checks. |
| `pnpm build` | Production build. The app becomes a static site in `packages/app/dist`; folder projects need it served over https or from localhost. |
| `pnpm e2e:install` | Once: install the Chromium the end-to-end tests use. |
| `pnpm e2e` | End-to-end tests, without the `@trace` and `@timing` specs. |
| `pnpm e2e:timing` | The specs with a time budget (`@timing`), one at a time. |
| `pnpm e2e:trace` | Redo the mouse traces of the test houses (`@trace` specs) and rewrite their saved plans. On CI this is the manual "e2e trace" workflow. |
| `pnpm generate:schema` | Regenerate the JSON Schema after a schema change. |
| `pnpm generate:sample` | Regenerate the sample project. |

The end-to-end tests start their own server on port 5217. Set `E2E_PORT` to use another port, and `E2E_PREVIEW=1` to test the production build instead of the dev server.

### CI

Every pull request runs format, typecheck, unit tests, a check that the generated schema and sample are up to date, and the end-to-end tests (in four shards, with the timing specs on a machine of their own). A pull request that changes only docs puts `[skip ci]` in its title and head commit.

## Contributing

Bug reports and ideas are welcome in [GitHub Issues](https://github.com/hawle/Wirepath/issues). Please use the terms from the [glossary](CONTEXT.md). The conventions for coding agents (issue tracker, triage labels, domain docs) are in [`docs/agents/`](docs/agents/).

## License

Wirepath is free software under the [GNU General Public License v3.0](LICENSE).
