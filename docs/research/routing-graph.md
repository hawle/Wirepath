# Research: Routing graph and pathfinding

> Note: where this research proposes saved Trunk objects, pinned Trunks or `trunk` / `crossing` segment kinds, it is superseded by #157 and #158 (no Trunk or Crossing objects; see the spec).

Ticket: [#156](https://github.com/hawle/Wirepath/issues/156), map [#154](https://github.com/hawle/Wirepath/issues/154). Written 2026-12-01. Feeds #157 (Routing data model), #158 (Router rules and costs), #159 (Incremental re-route).

Question: how should the router's 3D graph and search be built? Grid resolution and node counts, A\* vs Dijkstra, how shared **Trunks** emerge, rip-up-and-reroute ordering, determinism, and Web Worker budgets (Plan transfer cost, cancellation).

## Answer in short

| Topic | Recommendation |
| --- | --- |
| Attic grid | 10 cm lattice on the attic cable plane, aligned to the Level's dominant Wall face direction, 8-connected (0/45/90°), clipped to the building, edges that touch a **Keep-out area** or **Opening** removed. Off-grid terminals (boxes, **Drill points**, area corners) join the lattice by short escape edges, so nothing the user placed is snapped. About 9k–17k lattice points per house. |
| Search | A\* everywhere (Dijkstra is A\* with h = 0). Octile heuristic scaled by the cheapest cost per mm any edge can have, so it stays admissible with Trunk discounts. Integer costs. Room level uses the same code on a much smaller graph. |
| Trunks | Two steps. (1) **Trunk proposal**: one Steiner tree from the board to every room junction box and direct-connection drop, built with the Takahashi–Matsuyama heuristic (the same tree-growing loop PathFinder uses). (2) Each cable is routed by A\* where edges on the proposed Trunk and edges already carrying other cables are cheaper (a concave, "buy-at-bulk" edge cost). Sharing emerges from the discount, not from capacity. |
| Rip-up | Fixed order: farthest box first (straight-line mm, tie-break by cable id). Each pass reroutes every unpinned cable in that order against the others' current usage. Keep the best result by total cost, stop after 3 passes or when nothing changes. PathFinder's congestion terms are not needed: attic edges have no capacity. |
| Determinism | Integer costs (no `Math.hypot`, `sin`, `cos` in cost or comparison), a heap with a total tie-break (f, then h, then node index), fixed neighbour order, explicit id comparators on every sort, no `Math.random` / `Date`. |
| Worker | Send a routing input (the sample `plan.json` is 40 KB, well under the 100 KiB that stays inside a 100 ms budget even on slow devices), return routes as transferred `ArrayBuffer`s. Every request carries a generation number; stale results are dropped, and a superseded full run is stopped with `worker.terminate()` and a fresh worker. Targets: incremental re-route < 100 ms, full route / Re-optimize < 2 s, both to be confirmed by a benchmark on the four houses. |

The rest of this note gives the evidence and the numbers behind each row.

## 1. The project's constraints

From `docs/Wirepath — Spec v0.2.md` (Routing model, Wiring model), `CONTEXT.md` and [ADR-0001](../adr/0001-room-hub-wiring.md):

- Two stages, independent by design (ADR-0001): **trunk level** (feeders board → room junction box, hub links box → box, direct connections) searches the whole attic floor; **room level** (box → devices) uses **Wall zones**, **Device stubs** and the attic when it saves enough length against the **Drill point** cost.
- Graph nodes in the spec: device and box positions, Drill points, attic grid points, attic area corners, wall zone corners. Edges: straight attic runs, wall zone and device stub runs, vertical **Drops**.
- Attic areas: **Trunk area** (cheaper), **Avoid area** (raised sharply; **Crossings** few, short, right-angled, bundled), **Keep-out area** (forbidden). Areas are drawn on a 10 cm grid; Trunk drag snaps to 10 cm.
- "To form shared trunks, edges that already carry cables get cheaper." "Cables are routed in a fixed order (farthest box first), then improved by rip-up-and-reroute passes (max 3, or until nothing changes). Deterministic."
- Engine rule: routing is a pure function, same input same output, unit-tested on fixed sample projects. From Milestone 4 it runs in a Web Worker.
- Hard constraints: no route through a Keep-out area or an Opening; no boxes in the attic; Drops are vertical. Joints never in the attic, so an attic route is a plain path per cable: no branching inside a cable.

That last point matters for the algorithm: every cable is a two-terminal path. The only "tree" in the problem is the set of Trunks shared by many cables.

## 2. Attic size and node counts

Measured or estimated footprints of the four acceptance houses:

| House | Footprint (bounding box) | Source | 10 cm lattice points | 5 cm lattice points |
| --- | --- | --- | --- | --- |
| Sample (`docs/example-floorplan.png`) | 18.1 × 9.3 m | measured: Wall face extents in `packages/engine/src/sample-input.ts` (x −12 294…5 803 mm, y −7 529…1 776 mm) | ≈ 17 100 | ≈ 67 000 |
| `docs/fp-01.png` | 12.2 × 9.1 m (40′ × 30′ dimensioned on the plan) | read from the image | ≈ 11 300 | ≈ 44 500 |
| `docs/fp-02.jpg` | ≈ 9 × 23 m (narrow-lot plan, estimated from room labels) | estimate | ≈ 20 700 | ≈ 83 000 |
| `docs/fp-03.png`, first floor (top Level, the attic) | ≈ 11.5 × 7.5 m (estimated from room labels) | estimate | ≈ 8 600 | ≈ 34 500 |

Clipping to the building (rooms plus paired Wall bands) removes a further 10–20 % on L-shaped plans. Lattice edges are about 4× the points (8-connected, each edge counted once).

If the bend cost (rank 4 at trunk level, rank 3 at room level) is exact, the search state is (point, incoming direction): 8× the points, about 140 k states for the sample at 10 cm, 540 k at 5 cm.

**Why 10 cm.** It is the snap the spec already uses for attic areas and for Trunk drag, so a dragged Trunk lands on lattice points and needs no re-snapping. Real attic cable positions are not more precise than that (cables are clipped to joists or laid on boards). 5 cm quadruples every count with no visible gain. Coarser (20–25 cm) would make narrow gaps between keep-outs vanish and Crossings jumpy.

**Terminals stay exact.** Box positions, Drill points and Avoid/Keep-out corners are generally not on the lattice. Following the spec's node list, insert them as extra nodes and connect each to its nearest lattice points by straight escape edges (checked against keep-outs like any edge). A terminal is never moved to the lattice: that would silently move what the user drew.

**A sparser alternative, for later.** Hanan (1966) showed a rectilinear Steiner minimal tree can always be found on the grid formed by the horizontal and vertical lines through the terminals (the Hanan grid). A Hanan-style graph through terminals and area corners would have a few hundred to a few thousand nodes instead of ~17 k. It is not recommended for Milestone 4: 45° runs, Trunk drag to arbitrary 10 cm positions and Waypoints would all add lines, and the uniform lattice is already small enough (section 5). Keep it as the optimisation to reach for if the benchmark misses its budget.

**Grid orientation.** Align the lattice with the Level's dominant Wall face direction (largest total face length per direction, mod 90°), so runs along walls are straight lattice lines. All four houses are axis-aligned, so for them this is the identity.

**Edge costs from areas.** An edge takes the strongest area kind that its segment touches (keep-out over avoid over trunk, as the spec says for overlaps). Keep-out and Opening edges are removed, not just made expensive, so "no route" is detectable.

## 3. Search: A\* vs Dijkstra

- Dijkstra and Lee's maze router (Lee 1961, the original grid router) expand in all directions; A\* (Hart, Nilsson, Raphael 1968) adds a heuristic h(n) and returns an optimal path as long as h never overestimates the remaining cost (admissible). With h = 0 A\* is Dijkstra, so one implementation covers both stages.
- **The discount weakens the heuristic.** With Trunk areas and shared-edge discounts, the cheapest edge can cost, say, 0.3× its length. The admissible heuristic is then 0.3 × octile distance, which guides the search much less. Two remedies, both deterministic: limit the search to the terminals' bounding box plus a margin (VTR's PathFinder router does this: `--bb_factor`, default 3 channels "outside of the bounding box of its pins a route can go"), and, if needed, an inflated heuristic (VTR's `--astar_fac`, default 1.2: "Values between 1 and 2 are reasonable, with higher values trading some quality for reduced CPU time"). Start with exact A\* plus a bounding box (for example 3 m margin, grown if no route is found).
- **Jump point search** (Harabor and Grastien 2011) is a well-known speed-up for grids, but it assumes uniform edge costs, which the area and sharing costs break. Not applicable.
- **Room level** graphs are per room (wall zone corners, device stubs, drill points, a few attic drop nodes): tens to hundreds of nodes. Plain A\* (or Dijkstra) is instant there.

## 4. How Trunks emerge

### What PathFinder actually solves, and why it is the mirror image

PathFinder (McMurchie and Ebeling, FPGA '95) prices each routing node as

> c_n = (b_n + h_n) · p_n

"where b_n is the base cost of using n, h_n is related to the history of congestion on n during previous iterations of the global router, and p_n is related to the number of other signals presently using n." It rips up and reroutes every signal every iteration, starting with no penalty ("During the first iteration of the global router, p_n is initialized to one, thus no penalty is imposed") and raising it gradually, because "if the increase is too abrupt, signals may be forced to take high cost routes that lead to other congestion. Just as in the standard rip-up and retry scheme, the ordering would become important." VTR's current defaults for the same loop: `--first_iter_pres_fac 0.0`, `--initial_pres_fac 0.5`, `--pres_fac_mult 1.3`, `--acc_fac 1`, `--max_router_iterations 50`.

PathFinder pushes signals **apart**, because FPGA wires have capacity 1. An attic has no such capacity: any number of cables may lie side by side, and the spec wants them **together**. So Wirepath needs the opposite pressure: edges get cheaper with use. The p_n and h_n machinery is only needed if a bundle-size limit is added (for example, a derating group cap in Milestone 5); then it applies unchanged on top.

### The right model: concave edge cost

Network design calls this a buy-at-bulk (or fixed-charge) problem: an edge's cost grows less than linearly with the number of cables on it (Awerbuch and Azar 1997). The first cable "pays" for opening a path through the attic; the next ones ride along cheaply. That is exactly "most cables in shared trunks" ranked first at trunk level. Concave costs make the optimum a tree-like set of shared paths, which is what a Trunk is.

### Recommended mechanism

1. **Trunk proposal (one Steiner tree).** Terminals: the board's Drop point, each room junction box's Drop point, each direct connection's Drop point. Grow a tree from the board: repeatedly run a shortest-path search from the whole current tree to the nearest unconnected terminal and add that path (Takahashi and Matsuyama 1980; a 2-approximation of the Steiner tree, like Kou, Markowsky and Berman 1981). PathFinder builds its routing trees the same way: after each sink is found "all locations on routes to previously-found sinks are used as potential sources for routes to subsequent sinks. This is similar to Prim's algorithm". Edge costs here are base length × area factor. The tree's maximal paths between branch points become the proposed **Trunks** (with stable ids, see #157).
2. **Per-cable routing with discounts.** Route each cable with A\* where an edge costs
   `length × areaFactor × (onTrunk ? trunkFactor : 1) × (carriedByOthers ? shareFactor : 1)` (all integer fixed-point, section 6). The Trunk proposal pulls cables onto it; the share discount lets the rip-up passes discover sharing the proposal missed (hub links, direct connections). Pinned Trunks and Waypoints are honoured by forcing the path through them (route in legs between pinned points).
3. **Crossings** fall out of the same cost: an Avoid edge is expensive, but once one cable has crossed, the share discount makes the next cables reuse that Crossing, giving "bundled, as few as possible". Right-angled crossings can be encouraged by charging Avoid edges by the length inside the area plus a bend penalty there (rule detail for #158).

Choosing the factors (trunk, share, avoid, drill point, bend) is a rules question for #158; this note only fixes their form.

## 5. Rip-up-and-reroute ordering

- **Initial order:** farthest box first, as the spec says, measured as straight-line mm from the board to the box (integer), tie-break by cable id. Long feeders lay the spine; shorter ones join it. With sequential routing the order matters (PathFinder's own Figure 1 shows a case where only one order reaches the minimum), which is the reason for the passes.
- **Passes** (the classic rip-up-and-reroute loop of Nair 1987, and PathFinder's outer loop): in each pass, for every unpinned cable in the same fixed order, remove its usage, reroute it against the others' current usage, put it back. Stop when a pass changes no route, or after 3 passes (spec).
- **Keep the best, not the last.** Discounts can make a pass worse overall (two cables can trade places). Score each pass by the total cost (the Route summary's figures folded into the weighted cost) and return the best pass. This keeps the result monotone, which matters for the Route summary and for Re-optimize's "shows the gain before the user accepts".
- **Pinned** cables, Trunks, segments and boxes are never ripped up, but their usage counts for the discount.

Rough work count: the sample has 26 devices; with the room-hub model (one box per room per cross-section, feeders plus hub links plus direct connections) trunk level has on the order of 15–40 cables. At 4 searches per cable (initial plus 3 passes) that is up to ~160 A\* searches over ≤ 140 k states with a bounding box cutting most of them. Order of magnitude: a JS binary-heap A\* expands on the order of a million states per second (my estimate, not a measured figure for this code), so a full run should land between a few hundred ms and ~2 s. This is the number the benchmark must confirm (see section 7).

## 6. Determinism

Same input, same output, in Node (tests), the main thread and the Worker, on every browser:

- **Integer costs.** Store costs as integers: lengths in mm (the plan already stores whole mm) times integer weights. Straight lattice edges are exact (100 mm); 45° edges use a fixed integer (141 for 100 mm) rather than a computed square root. ECMAScript leaves `hypot`, `sin`, `cos`, `atan2`, `pow`, `exp`, `log` and others "implementation-approximated" ("some latitude is allowed in the choice of approximation algorithms"), so they may differ by an ulp between engines; `Math.sqrt` is exactly specified. Several engine modules already use `Math.hypot` (geometry, headroom); that is fine for display and snapping, but its results must not enter router cost comparisons.
- **Total tie-break in the heap.** Order by (f, then h ascending, then node index ascending). Equal-cost paths are common on a uniform lattice; without a total order the path depends on heap internals.
- **Fixed neighbour order** (for example E, NE, N, NW, W, SW, S, SE) and lattice indices that depend only on the input geometry (origin and orientation derived from the plan, not from iteration order).
- **Sorts.** `Array.prototype.sort` must be stable since ES2019; always pass an explicit comparator that ends with an id comparison. `Map`/`Set` iterate in insertion order, so build them from sorted inputs.
- **No `Math.random`, no `Date`, no time budgets inside the algorithm** (a "stop after 500 ms" would make results depend on machine speed). Cancellation discards a run; it never shortens one that is then used.
- **Incremental vs full.** An incremental re-route (#159) is deterministic given the plan and the previous routes; it is not expected to equal a full run. That is the spec's design (Re-optimize shows the gain). Test both: full routing on the fixed sample projects, and incremental routing on (sample, previous result, edit).

## 7. Web Worker budget

**Transfer cost.** `postMessage` copies with the structured clone algorithm; transferring an `ArrayBuffer` instead moves it "in a fast and efficient zero-copy operation", after which the sender's copy is unusable (MDN). Surma's measurements (Chrome team, 2019): clone time is roughly proportional to the JSON size; "even on the slowest devices, you can postMessage() objects up to 100KiB and stay within your budget" (100 ms, RAIL), and "everything up to 10KiB will not pose a risk to your animation budget" (16 ms).

The sample project's `plan.json` serialises to 40 KB (catalog included; the Underlay image is a separate file and never needs to go to the router). So:

- **Request:** send a routing input object (the Plan minus Underlays and snapshots, plus the previous routes for incremental runs). Expect 30–100 KB: within budget, no custom serialisation needed. Optionally keep the last input in the worker and send only edits, but this is not needed for the four houses.
- **Response:** route polylines for 30–80 cables are small; pack them into one `Float64Array`/`Int32Array` with an index table and transfer the buffer, or send plain objects (also under 100 KiB). Plain objects are simpler; switch only if profiling says so.
- **The lattice** is built inside the worker from the input (a few ms for ~17 k points) and cached between runs while the Level geometry and attic areas are unchanged.

**Cancellation.** A worker running a synchronous loop does not see new messages until it returns. Options:

1. **Generation numbers (always).** Every request carries an increasing id; the app ignores any result whose id is not the latest. Enough for incremental re-routes, which are short.
2. **Terminate and respawn (for a superseded full run).** `worker.terminate()` "immediately terminates the Worker. This does not offer the worker an opportunity to finish its operations" (MDN). Re-create the worker for the next request; costs a module load, tens of ms.
3. **Cooperative checks between cables or passes**, by yielding to the event loop, so a "cancel" message can land. Possible, but adds async plumbing to a pure engine; not needed if (1) and (2) are used.
4. **A `SharedArrayBuffer` cancel flag** is the cleanest cooperative signal, but requires the page to be cross-origin isolated (COOP/COEP headers; MDN: "To use shared memory your document must be in a secure context and cross-origin isolated"). A static host may not let us set those headers. Do not depend on it.

Recommended: (1) + (2).

**Budgets to hold (proposed acceptance numbers for the PRD):** superseded by the budgets in PRD #172 "Worker" and the spec, which win where they differ.

| Operation | Target | Why |
| --- | --- | --- |
| Incremental re-route after an edit or drag-drop | < 100 ms worker time on the sample | Feels immediate (RAIL response) |
| Full route / Re-optimize, any of the four houses | < 2 s, with progress per pass | A user-triggered action; the UI never blocks because it runs in the worker |
| Message transfer each way | < 10 ms | Inputs stay well under 100 KiB |

These need a benchmark ticket (or a check in the router ticket): route the four houses in Node with Vitest bench, report states expanded and ms per pass.

## 8. Open points for other tickets

- **#157 Routing data model.** Trunks need stable ids that survive re-routes (for pinning and #43): derive a Trunk's id from its end terminals, not from search order. Store routes as integer mm polylines per segment kind (trunk, crossing, drop, wall zone, device stub). Store lattice-independent geometry only; the lattice is a derived, cached structure, never saved.
- **#158 Router rules and costs.** Fix the integer weights: trunkFactor, shareFactor, avoid factor, drill point cost, bend cost, and how the spec's ranked cost weights map to one weighted sum. Decide whether low **Headroom** (< 0.5 m, no access) should raise attic edge cost: the spec says nothing, but an installer cannot reach those cables. Also decide whether exact bend cost (8× states) is worth it versus a parent-direction approximation.
- **#158 / topology: two Levels (`fp-03`).** The attic belongs to the top Level only, and floor and slab routes are excluded from v1. On a two-Level house the board and the ground-floor rooms sit under an occupied floor: feeders need a vertical path through walls from the ground floor to the top attic, and ground-floor ceiling lights have no attic above them. The spec's graph has no such riser edge yet. This needs a decision before the PRD (for example: a vertical wall-zone riser between Levels, costed like Drops, and ground-floor ceiling devices reached by a wall-zone run to the ceiling).
- **#159 Incremental re-route.** "Affected cables" should be: cables whose terminals moved, whose route touches a changed area or Opening, plus cables that shared an edge with a ripped-up cable only if their cost improves (one rip-up pass restricted to that set). The worker generation number (section 7) belongs to this ticket too.

## Sources

Primary, read for this note:

- L. McMurchie, C. Ebeling, "PathFinder: A Negotiation-Based Performance-Driven Router for FPGAs", FPGA '95, pp. 111–117, [doi:10.1145/201310.201328](https://dl.acm.org/doi/10.1145/201310.201328); full text [UCI copy](https://www.cecs.uci.edu/~papers/compendium94-03/papers/1995/fpga95/pdffiles/6a.pdf). Cost equation, negotiation, tree growth quoted above.
- VTR (Verilog-to-Routing) VPR command-line reference, router options: [docs.verilogtorouting.org](https://docs.verilogtorouting.org/en/latest/vpr/command_line_usage/) (`--max_router_iterations`, `--first_iter_pres_fac`, `--initial_pres_fac`, `--pres_fac_mult`, `--acc_fac`, `--bb_factor`, `--astar_fac`, `--router_algorithm`).
- ECMAScript specification, [tc39.es/ecma262](https://tc39.es/ecma262/): "Function Properties of the Math Object" (implementation-approximated functions), `Math.hypot`, `Math.sqrt`; ES2019 change requiring a stable `Array.prototype.sort`.
- MDN, [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects); [Worker.terminate()](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate); [SharedArrayBuffer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer) (cross-origin isolation requirement).
- S. Surma, ["Is postMessage slow?"](https://surma.dev/things/is-postmessage-slow/) (2019): structured clone cost vs payload size, 100 KiB / 10 KiB budgets.
- Project: `docs/Wirepath — Spec v0.2.md`, `CONTEXT.md`, `docs/adr/0001-room-hub-wiring.md`, `packages/engine/src/sample-input.ts`, `example-house.ts`, `headroom.ts`, `docs/fp-01.png`, `docs/fp-02.jpg`, `docs/fp-03.png`.

Classic references, cited for the algorithm they introduced (bibliographic, not re-read for this note):

- P. E. Hart, N. J. Nilsson, B. Raphael, "A Formal Basis for the Heuristic Determination of Minimum Cost Paths", IEEE Trans. Systems Science and Cybernetics 4(2), 1968 (A\*).
- C. Y. Lee, "An Algorithm for Path Connections and Its Applications", IRE Trans. Electronic Computers EC-10, 1961 (maze routing).
- M. Hanan, "On Steiner's Problem with Rectilinear Distance", SIAM J. Applied Mathematics 14(2), 1966 (Hanan grid).
- H. Takahashi, A. Matsuyama, "An approximate solution for the Steiner problem in graphs", Math. Japonica 24, 1980; L. Kou, G. Markowsky, L. Berman, "A fast algorithm for Steiner trees", Acta Informatica 15, 1981.
- R. Nair, "A Simple Yet Effective Technique for Global Wiring", IEEE Trans. CAD 6(2), 1987 (rip-up-and-reroute of all nets per pass).
- B. Awerbuch, Y. Azar, "Buy-at-bulk network design", FOCS 1997 (concave edge costs favour shared paths).
- D. Harabor, A. Grastien, "Online Graph Pruning for Pathfinding on Grid Maps", AAAI 2011 (jump point search; uniform-cost grids).

Unverified: the "about a million A\* states per second in JS" figure in section 5 is an estimate, not a measurement; the fp-02 and fp-03 footprints are estimated from room labels.
