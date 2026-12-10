<img src="packages/app/public/favicon.svg" alt="Wirepath logo" width="96">

# Wirepath

A browser-based home electrical planner. It turns a floorplan and a device layout into a conductor-level wiring plan with real 3D cable routes through walls, ceilings and the attic, bundled along the Trunk areas you draw, a protection suggestion per Meter, rule checks with Warnings, and an exact bill of materials.

![The example house in Wirepath: the 2D plan on the left, the 3D view with the roof and attic on the right](packages/app/public/start/sample-house.jpg)

## Status

Milestones 1 to 5 are done:

1. **Engine core:** the data model, the project folder with `plan.json` and Snapshots, validation, a sample project.
2. **2D editor:** calibration, Wall faces and Walls, rooms, openings, Levels and roof, devices, attic areas; save, open and Snapshots.
3. **3D view:** the building with see-through Walls, devices at their heights, the roof and the attic.
4. **Routing:** Circuits and Room junction boxes, a router in a Web Worker that runs cables through the attic, wall zones and ceilings, routes in 2D and 3D coloured by Circuit, Waypoints by drag, Re-optimize and the Route summary.
5. **Wiring, BOM and circuits:** cable types and Conductors, Joints and boxes, Conduit per numbered Segment, circuit splitting by Outlets and load, Meters, phases and voltage drop, the protection suggestion on one Circuits page, rule checks with Suggested fixes and a Warnings list, and a BOM tab with CSV export and an A4 print.

Milestone 6, light suggestion, comes next. Follow-ups from testing on a real house are in [GitHub Issues](https://github.com/hawle/Wirepath/issues).

## Repository

- `packages/engine`: pure TypeScript engine (no DOM): the plan and its edits, derived Walls and rooms, the router, wiring, protection, rule checks and the BOM. Its schema, in zod, is the single source for the types, load-time validation and the generated JSON Schema in `packages/engine/schema/`.
- `packages/app`: the browser app (Vite, React, Zustand, shadcn/ui on Tailwind; plain SVG for the 2D plan, react-three-fiber for 3D; the router runs in a Web Worker). Run it with `pnpm dev`.
- `prototypes/`: throwaway milestone 0 prototype (3D route view). To view it, run `python3 -m http.server` in the repo root and open `/prototypes/route-view.html`.

## Development

Requires Node 24+ and pnpm 10. If pnpm isn't installed, prefix the commands with `npx -y pnpm@10.18.0`.

```sh
pnpm install
pnpm dev               # the app, on http://localhost:5173
pnpm test              # unit tests (vitest)
pnpm e2e:install       # once: the Chromium that the end-to-end tests use
pnpm e2e               # end-to-end tests (Playwright, packages/app/e2e), without the @trace and @timing specs
pnpm e2e:timing        # the specs with a time budget (@timing), one at a time
pnpm e2e:trace         # redo the house mouse traces (@trace specs) and rewrite their saved plans; on CI: the "e2e trace" workflow
pnpm typecheck
pnpm build
pnpm format            # prettier (pnpm format:check only checks)
pnpm generate:schema   # regenerate the JSON Schema after schema changes
pnpm generate:sample   # regenerate the sample project (the example floor plan house, built by engine edits)
```

CI runs format, typecheck, unit tests and the end-to-end tests (four shards, plus the timing specs on their own) on every pull request. A docs-only pull request puts `[skip ci]` in its title and head commit.

## Docs

- [Spec v0.2](docs/Wirepath%20—%20Spec%20v0.2.md): scope, architecture, data model, wiring and routing models, rules, BOM, milestones
- [CONTEXT.md](CONTEXT.md): domain glossary (use these terms in code, issues and docs)
- [docs/adr/](docs/adr/): architectural decisions
- [docs/reference/](docs/reference/): reference calculations and tables
- [docs/agents/](docs/agents/): conventions for coding agents (issue tracker, triage labels, domain docs)

Issues live in [GitHub Issues](https://github.com/hawle/Wirepath/issues).

## License

[GPL-3.0](LICENSE)
