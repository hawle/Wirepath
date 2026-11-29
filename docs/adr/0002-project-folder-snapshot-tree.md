# Project is a folder with a snapshot tree

A project is a folder holding `plan.json` (the **Working state**) and `snapshots/<id>-<slug>.json`, each a full read-only copy of the plan that records its parent snapshot. We chose this because the user experiments heavily (cable sizes, trunk areas, walls) and must be able to return to any saved state and branch from it without losing later work, while every file stays plain, diffable JSON that works with git and simple backups.

## Considered Options

- **One JSON file with embedded history**: easy to share as one file, but grows without bound and makes diffs of the working state noisy.
- **Linear history (restore discards later snapshots)**: simpler, but loses experiments.
- **Named branches (git-style)**: more power than one user needs; the parent pointer already gives a tree.

## Consequences

- File access must open a folder (File System Access API); the fallback is a zip download/upload of the folder.
- Snapshots are full copies, not diffs: simpler and robust, at the cost of disk space (small for a house plan).
