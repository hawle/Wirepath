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
