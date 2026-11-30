# Wirepath

A browser-based home electrical planner. It turns a floorplan and a device layout into a conductor-level wiring plan with real 3D cable routes through walls, ceilings and the attic, a suggested attic trunk layout, and an exact bill of materials.

Status: milestone 1 (engine core) is done: the data model, the project folder with `plan.json` and Snapshots, schema migrations, validation, and a sample project. Milestone 2 (the 2D editor) is under way: the app shell with a read-only canvas exists; the drawing tools come next.

## Repository

- `packages/engine`: pure TypeScript engine (no DOM). Its schema, in zod, is the single source for the types, load-time validation and the generated JSON Schema in `packages/engine/schema/`.
- `packages/app`: the browser app (Vite, React, Zustand, plain SVG). Run it with `pnpm dev`.
- `prototypes/`: throwaway milestone 0 prototype (3D route view). To view it, run `python3 -m http.server` in the repo root and open `/prototypes/route-view.html`.

## Development

Requires Node 24+ and pnpm 10. If pnpm isn't installed, prefix the commands with `npx -y pnpm@10.18.0`.

```sh
pnpm install
pnpm dev               # the app, on http://localhost:5173
pnpm test              # unit tests (vitest)
pnpm e2e:install       # once: the Chromium that the end-to-end tests use
pnpm e2e               # end-to-end tests (Playwright, packages/app/e2e)
pnpm typecheck
pnpm format            # prettier
pnpm generate:schema   # regenerate the JSON Schema after schema changes
pnpm generate:sample   # regenerate the sample project (the example floor plan house, built by engine edits)
```

CI runs format, typecheck, unit tests and the end-to-end tests on every pull request.

## Docs

- [Spec v0.2](docs/Wirepath%20—%20Spec%20v0.2.md): scope, architecture, data model, wiring and routing models, rules, BOM, milestones
- [CONTEXT.md](CONTEXT.md): domain glossary (use these terms in code, issues and docs)
- [docs/adr/](docs/adr/): architectural decisions
- [docs/reference/](docs/reference/): reference calculations and tables
- [docs/agents/](docs/agents/): conventions for coding agents (issue tracker, triage labels, domain docs)

Issues live in [GitHub Issues](https://github.com/hawle/Wirepath/issues).

## License

[GPL-3.0](LICENSE)
