# Room-hub wiring model

Each circuit runs as one star **Feeder** from the main board through the attic trunks to a **Room junction box**, and continues to further rooms by **Hub links**; inside a room, devices hang off that box as **Socket chains**, **Light chains** and **Switch cables**, with two-way **Travelers** also joined in the box. We chose this over switch-to-switch and light-to-switch wiring because it keeps joints in a few accessible, predictable places (boxes and device terminals, never the attic), which makes the Wago count exact and the router's two stages (trunk level, room level) independent.

## Considered Options

- **Joints spread through the installation** (switch-to-switch travelers, feeds through switch boxes): less cable, but joint locations become arbitrary and the BOM a guess.
- **One circuit per room per type, no Hub links**: simplest routing, but far too many breakers for a real house.

## Consequences

- Uses more cable than the minimum; the router's cost weights do not override the topology.
- Core counts are derived: a **Feeder** grows by two cores per **Impulse relay** on its circuit, and splits into parallel feeders when it exceeds the catalog's largest cable.
