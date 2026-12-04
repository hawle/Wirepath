# Prototype: Drag and pin (#163)

Throwaway prototype on branch `prototype/circuit-list-shadcn`. It is never merged. It builds on [Routes in the views](../routes-in-views/README.md), and the map is [#154](https://github.com/hawle/Wirepath/issues/154).

## Run it

```sh
cd packages/app && npx vite
http://localhost:5173/?house=sample&drag=A    # or drag=B, drag=C
```

Alt+← / Alt+→, or the pill at the bottom, switches between the variants.

## The three variants

| Key | Name | How a drag starts |
|---|---|---|
| A | Select, then drag a handle | Click a run, and a ⊕ handle appears at its middle. Drag it to move every cable on the run. Pick one cable in the Inspector, and handles appear on that cable's runs only. Boxes drag once they are picked. |
| B | Grab and drag | Press on any run and drag it. Every cable there follows. Alt+drag grabs only the cable under the pointer. Boxes drag directly. |
| C | Edit routes mode | Turn on **Edit routes** in the bottom bar. Every run of 1 m or more shows a ⊕, and every pin shows a handle. Drawing is paused until you press Done. |

These work the same in all three variants, in 2D and 3D:

- **A Waypoint is a ◆** in the colour of its Circuit. It turns red when it sits in a Keep-out area, and the Inspector then shows a **Route through keep-out** Warning. A dot in the middle means more than one cable is pinned there.
- **To move a Waypoint**, drag the ◆. **To remove it**, drag it back onto the route it would take without it ("Release to remove"), press Delete while it is picked, or use Remove Waypoint in the Inspector. A cable row has **Remove all** for its own Waypoints.
- **While you drag**, a dashed band runs from the pins on either side to the pointer. The drag snaps to the 100 mm lattice and stays at its height (attic plane or wall zone). A label says how many cables move. In 3D, a dashed line drops to the floor so you can read where the point is.
- **On release**, the cables dim for a moment while they re-route (#159). The new Waypoint is picked, and the Inspector lists the cables pinned through it. A toast says "Pinned 9 cables · Undo ⌘Z".
- **A moved box** is pinned and shows a small dot. The Inspector says "Moved by you, so pinned here" and has an **Unpin** button.

## Round 2: your picks (1d, 2a, 3a)

- **Default is A, with Alt-drag:** you click a run or a Drill point to get a handle, and Alt+drag on any run moves only the cable under the pointer.
- **2D and 3D both edit routes.**
- **Drops and Drill points move. Device stubs don't.** If you drag a Drop sideways, or drag its Drill point, the hole in the ceiling moves. The pin is a ceiling Waypoint tied to that end of each cable. The cable then runs along the wall zone from its box or device to the new hole, and goes up there. A Device stub (or a light's short run to the ceiling) moves only when you move the device itself.
- **A Drill point under a box:** most Drops start at a junction box, so the hole sits under it. When you pick the box, a ring appears around it. Drag the ring to move the Drill point, or the middle to move the box.
- **The Inspector** names a moved Drop "Drill point · moved by you", with a **Put the Drill point back** button. You can also drag the hole back onto its old spot.

## Where the code is

| File | What |
|---|---|
| `prototypeWiring/pins.ts` | Pins store: Waypoints per cable key, box moves, undo, the `?drag=` variant, keys |
| `prototypeWiring/drag.ts` | The drag itself (plan mm): start a run, Waypoint or box drag; move; release; remove-on-drag-back |
| `prototypeWiring/Pins2D.tsx` | 2D handles, ◆ markers, the band, box hit areas; `useHandles` (which handles each variant shows) |
| `prototypeWiring/Pins3D.tsx` | The same in 3D: the pointer is projected onto the drag's horizontal plane, and the camera controls are paused during a drag |
| `prototypeWiring/PinsUi.tsx` | Variant pill, Edit routes toggle and banner, Undo toast, the pins in the Inspector |
| `prototypeWiring/routes.ts` | The fake router now routes through Waypoints (x then y to each) and uses moved boxes |

## Limits of the fake

- The fake router doesn't reroute around a Waypoint. It goes straight to it, x first and then y, so a pinned route can look odd.
- Device stubs have no handles on purpose (they move with their device).
- Undo is a small local stack for pins only. In the app, a pin and its re-route are one undo step (#159).
- The status bar's 3D hint still says "Editing is in 2D".

## Stills

| File | Shows |
|---|---|
| `A-1-ready.png` → `A-4-back.png` | A in 2D: pick a run, drag the handle, pinned (toast + Inspector), drag back to remove |
| `B-2-dragging.png` | B: grabbing a run directly |
| `C-1-ready.png` | C: Edit routes on, ⊕ on every run |
| `A3d-2-dragging.png`, `A3d-3-pinned.png` | A in 3D-only: drag on the attic plane, the Waypoint picked |
| `box-2-pinned.png` | A box moved and pinned, Unpin in the Inspector |
| `R2-drop-2d-dragging.png`, `R2-drop-2d-pinned.png` | Round 2: dragging the board's Drill point (8 Feeders), then the moved Drop picked |
| `R2-drop-3d-dragging.png` | Round 2: the same in 3D, on the ceiling plane |
