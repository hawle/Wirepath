# Milestone 0 — 3D route view prototype: working plan (resume here)

Status: planned, not built. Next step: write `prototypes/route-view.html` and publish as an Artifact (icon "map" or "house").

## Stack
- Single HTML page, three.js 0.160.0 via importmap from cdn.jsdelivr.net/npm (three + examples/jsm OrbitControls, CSS2DRenderer).
- Theme tokens on :root, light + dark blocks. Inter / Space Grotesk (or subject-specific pair).

## Sample house (from docs/example-floorplan.png, ~43 px/m, origin = top-left interior corner, metres)
| Space | Type | x | y |
|---|---|---|---|
| Kitchen (+dining) | kitchen | 0–3.2 | 0–5.6 |
| Living | living | 3.2–9.1 | 0–5.8 |
| Bedroom 3 | bedroom | 9.1–12.0 | 0–4.6 |
| Bedroom 2 | bedroom | 12.0–14.7 | 0–4.6 |
| Corridor (Közlekedő) | hallway | 9.1–14.7 | 4.6–5.8 |
| Laundry | utility | 0–3.3 | 5.8–9.1 |
| Hallway (Előszoba, entrance at bottom ~x4.2) | hallway | 3.3–5.4 | 5.8–9.1 |
| Bathroom | bathroom | 5.4–9.1 | 5.8–9.1 |
| Bedroom 1 | bedroom | 9.1–14.7 | 5.8–9.1 |
| Carport/garage | garage/outdoor | -3.4–0 | 3.2–9.1 |
| Terrace | outdoor | 0.2–9.3 | -2.4–0 |

Ceiling 2.7 m; attic cable plane z 2.95; gable roof, ridge along x at y 4.55. Board on hallway wall x 3.35, y 6.6, z 1.5.

## Attic areas
- Trunk areas: 1.2 m strips along top (y 0–1.2) and bottom (y 7.9–9.1) eaves.
- Avoid area: walkway along ridge y 4.0–4.8, x 4–11 (partial, so going around is possible).
- Keep-out: chimney in living ~ (6.5, 1.5) 0.6×0.6; hatch in hallway ~ (4.3, 6.8).

## Circuits (hue family per kind: lighting warm, sockets blue/green, dedicated red/purple)
L1 Lighting Kitchen/Dining(+Laundry) B10 3×1.5 · L2 Lighting Living/Bath/Hallway B10, feeder 5×1.5 (impulse relay hallway) · L3 Lighting Bedrooms 1–3 (feeder → B3 box, hub links → B2, B1) · L4 Lighting Outdoor (via hallway 1.5 box) · S1 Kitchen counter · S2 Living/Dining/Hallway · S3 Bedrooms 1–3 (hub links) · S4 Bathroom (wet) · S5 Laundry (wet) · D1 Cooktop 3-phase 5×2.5 direct · D2 Oven direct · D3 Washing machine direct · D4 Dishwasher direct.
Room junction boxes: one 1.5 + one 2.5 per room, above the door, z 2.4.

## Router (in-page, deterministic)
- Attic grid 0.5 m, 4-neighbour, state = (node, dir) for bend cost 0.3. Edge cost: base 1, trunk area ×0.6, avoid area ×8, keep-out removed, edge already used ×0.4.
- Farthest box first, then 3 rip-up-and-reroute passes. Drops = vertical from attic to box/light/direct device.
- Room level: socket chains and switch cables along the room perimeter at z 2.4 (upper horizontal zone), vertical device stubs down. Light chains hop via attic.
- Segments = maximal runs of edges with identical cable set → clickable: length, cables count×type, conduit suggestion (docs/reference/conduit-fill.md; corrugated IDs M16 10.7, M20 14.1, M25 18.3, M32 24.3, M40 31.2, M50 39.6; ODs 3×1.5 9.0, 3×2.5 10.0, 5×1.5 10.5, 5×2.5 11.5 mm; limits 53/31/40%; up to 4 equal conduits).
- Bundles drawn as thin tubes offset per slot on shared edges.

## UI
- Left panel: circuit list with colour + filter checkboxes; layer toggles (roof, ceiling, walls, attic areas, labels).
- Route summary: total length, drill points, trunk share, delta vs previous.
- Toggles that re-route and show delta: trunk areas on/off, walkway crossing allow/dismiss, re-optimize passes 0/3.
- Click segment → cable list + conduit suggestion panel.
