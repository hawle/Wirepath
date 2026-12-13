# What plan.json holds

`plan.json` saves three tiers differently: **input** (everything the user draws and sets) is saved; the **accepted result** (Walls, Boxes, Circuits, RCD groups, Switched outputs, Cables, Routes, Route legs) is saved too, each object either **Locked** or a **Proposal**; and everything **derived** from those (Conductors, Joints, Warnings, Route summary, BOM) is recomputed on load and never saved. We chose this because routing is incremental and Re-optimize asks the user to accept a gain, which only means something if the last accepted routes survive a reload, while saving derived data would let it go stale against the input. The catalog and rule set are copied into the project at creation, so a project gives the same results forever, even after Wirepath's built-in values change.

## Considered Options

- **Input only, recompute everything on open**: smallest file, but reopening could show different routes than the user left (incremental and full routing do not always agree), and "accept the gain" becomes meaningless.
- **Save everything, derived data included**: most diffable, but Joints, Warnings and the BOM can contradict the input after a hand edit or merge.
- **Reference the built-in catalog and store only overrides**: smaller project, but a Wirepath update would silently change old projects and their Snapshots.

## Consequences

- Walls and Room junction boxes are Locked by default; cable runs stay Proposals until locked, and any re-route may change an unlocked run.
- Recalculated objects need IDs derived from what they connect, so the same cable keeps the same ID across recalculation, Snapshots and git diffs; objects the user creates use never-reused counters.
- The floor plan image is a separate file in the project folder, referenced by name, so Snapshots do not each carry a copy.

## Amendment 2026-12-11: the roof's Proposal is derived, not saved (#312)

The roof is the one Proposal that is not saved. Its Eave faces are derived on every read (`levelRoof`, engine `roof.ts`) from the Walls until the user locks them, because the Proposal has to follow wall edits: a saved list would go stale the moment a Wall moves, which is the contradiction this ADR avoids for derived data. Only once the user picks or unpicks an Eave face does `Roof.eaveWallFaceIds` get saved, and the roof is then Locked like any other Locked object.

## Amendment 2026-12-13: Routes are never Locked (#157)

A cable's Route is always a Proposal: it has no `locked` flag, and any re-route of that cable may change it. The user steers routes only through Waypoints and Room junction boxes, the two routing locks, so the Consequences line "cable runs stay Proposals until locked" no longer holds.
