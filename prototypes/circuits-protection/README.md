# Prototype: Circuits and diagram with protection and loads (#233)

Throwaway prototype on branch `prototype/circuits-protection`. It is never merged. The map is [#226](https://github.com/hawle/Wirepath/issues/226).

## Run it

```sh
cd packages/app && npx vite
http://localhost:5173/?house=sample&tab=circuits&layout=A&group=board   # layout=A..E, group=board|kind
```

Alt+← / Alt+→, or the pill at the bottom, switches the layout. **Group by Board | Kind** is in the page header. The sample house gets a Water heater in the Bathroom, on the night meter, which the user has taken off its RCD (locked), so a red Safety Warning shows.

## Round 1: the three diagram variants (superseded by round 2)

| Key | Name | How Meters and RCDs read | How a Circuit moves |
|---|---|---|---|
| A | Board tree | One outline: Meter → RCD → Circuit → boxes. The Meter row has main switch, SPD, main fuse and the L1/L2/L3 amps. Each Circuit row ends with MCB, phase and ΔU. | Drag the Circuit row onto an RCD row or a Meter row. Or pick it and use the Inspector. |
| B | RCD bands | A board strip on top per Meter: main switch, SPD, then an RCD bracket of Circuit chips (code, MCB, phase, kW). Phase bars at the right. The wiring tree below is as today, with RCD, MCB, phase and ΔU at the right of each Circuit. | Drag a chip between brackets or Meters. Clicking a chip picks the Circuit and scrolls the tree to it. |
| C | Protection table | Per Meter, a table grouped by RCD: Circuit, Breaker, 30 mA, Phase, Load, Length, ΔU, Outlets, Warning icon. A row opens to its boxes. | Drag a row onto another RCD group, or change the 30 mA cell. |

## The same in every variant

- **Circuits cards:** a line of chips under the cable line: `B16` `RCD 2` `L3` (each a dropdown), then kW, routed length and ΔU (amber over 3 %). A closed lock on a chip means you set it, so it is **locked**; hover shows the open lock, click unlocks it. Rule Warnings show on the card with their fixes.
- **Picking a Circuit** in the diagram opens its panel in the docked Inspector. It has its Warnings and fixes, Meter / 30 mA / Breaker / Phase selects, each with a lock beside it (closed = locked, open = unlocked; click toggles; changing a value locks it), Unlock all, then assessed load, outlets x / 6, routed length to the farthest device, voltage drop against 3 %, and the formula with the numbers in it.
- **Picking a Meter** shows its phase bars against the main fuse, and what the BOM counts for it (main switch, SPD, RCDs).
- **Picking a box** adds **Joints in this box** ("3× Wago 3 · 1× Wago 2", one row per role: N, PE, L, Ls).
- **RCBO per Circuit** switch above the diagram (the Rules setting from #231): RCD groups go away and each Circuit shows RCBO.
- **Warnings (n)** in the top bar on every tab. Red with a shield when there is a Safety Warning, amber otherwise. It opens a right drawer: Safety Warnings first, then grouped by kind, each row with its fixes. A banner on top says rules marked **Unverified** are not yet confirmed, with **Confirm rules**.

## Where the code is

| File | What |
|---|---|
| `packages/app/src/prototypeProtection/model.ts` | Fake protection suggestion (MCB, RCDs per Meter, largest-first phases, load, length from Routes, ΔU, Warnings and fixes), in-memory locks |
| `packages/app/src/prototypeProtection/ui.tsx` | Variant pill, chips, Warnings button and drawer, Circuit / Meter panels, Joints section |
| `packages/app/src/prototypeProtection/diagram.tsx` | The three variants and the drop targets |
| `packages/app/src/prototypeProtection/boot.ts` | `?house=sample` boot with the water heater |

## Limits of the fake

- Loads, phases and RCD groups are rough. Socket Circuits are taken as 2 kW; phase sums use 0.3 for sockets and 0.7 for appliances.
- The Washing machine Circuit's length is multiplied by 4 so one voltage-drop Warning shows.
- "Split the Circuit" and "Move to a new RCD" only show an alert.
- The status bar still counts the old Warnings (6), the top bar counts all (8).

## Stills

| File | Shows |
|---|---|
| `a.png`, `a2.png`, `a3.png` | A: the tree; a Circuit picked (voltage-drop Warning, selects, formula); a box picked (Joints) |
| `b.png` | B: board strip with RCD brackets, the No RCD bracket in red on the night meter |
| `c.png` | C: protection table |
| `cards.png`, `warn2.png` | Circuits cards with chips; the Warnings drawer |

## Round 1 feedback

- **Pinned → locked.** A field you set is *locked*, not pinned. The icon is a closed padlock; an unlocked field shows an open padlock (in the Inspector), and hovering a lock shows the other state. The Circuits cards' "Back to suggestions (n pinned)" now says "n locked", and a moved device shows the closed lock.

## Round 2: one Circuits page

Your call: **merge Circuits and Circuit diagram into one Circuits page**, with a docked Inspector, a **Group by Board | Kind** switch, and the cards' drag look. The top bar has Plan | Circuits only.

The same in every layout:

- **Cards as today:** drag a symbol onto another card to move a device. In Board grouping, drag a card's header onto another RCD, RCBO or Meter to move the Circuit there (it gets locked). Kind groups can't be drop targets, because a Circuit's kind comes from its devices.
- **Group by Board:** Meter → RCD 1, RCD 2 … then RCBO and No RCD when used. Each Meter has its main switch, SPD, main fuse and phase bars. **Group by Kind:** Lights / Sockets / Appliances, as on today's Circuits page.
- **Inspector, docked on the right:** click a card's header for its protection (locks), load and voltage drop, and its wiring (boxes in order). Then use Edit devices and name or Switch links. Click a box in the wiring for what is in it, its Switch links, its Joints, where it is on the plan, and Move up / down. A "← L2 …" line goes back to the Circuit. Click a Meter's name for its phases and BOM parts.

| Key | Name | Layout |
|---|---|---|
| A | Columns | One column per group, cards stacked (today's Circuits page, regrouped). In Board grouping the columns are RCDs, under each Meter. |
| B | List + detail | Compact cards on the left, grouped. The picked Circuit shows large in the middle with its rooms and its wiring. The Inspector holds protection, or the picked box. |
| C | Board strip + grid | The board on top as a strip: main switch, SPD, then each RCD as a bracket of Circuit chips (drag chips between brackets). Below, a grid of full cards per group. |
| D | Outline | One column. Group headers with a guide line, wide cards, and each card has **Wiring · n boxes**, which opens its boxes inline. |
| E | Lanes | One horizontal lane per group. The left cell names the group with its RCD, count and assessed kW, and the cards sit side by side and scroll sideways. |

Round 2 stills: `hA.png` (A, Board), `hA2.png` (A, a box picked), `hAk.png` (A, Kind), `hB.png`, `hC.png`, `hD.png` (wiring open), `hE.png`, `hEk.png` (E, Kind).
