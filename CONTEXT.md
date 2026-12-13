# Wirepath

A planner that turns a floorplan and a device layout into a conductor-level house wiring plan with real 3D cable routes and a bill of materials.

## Language

### Circuits and distribution

**Circuit**:
A set of devices protected by one breaker (or RCBO) on the main board.
_Avoid_: line, run

**Circuit group**:
The rule a user applies to decide which devices share a circuit, usually by room type and/or conductor cross-section (e.g. "Lighting — Bedrooms 1–3").
_Avoid_: zone (reserved for wall zones)

**Room junction box**:
The box in a room where the room's devices of a circuit are joined; the hub of the room-hub wiring model.
_Avoid_: hub, distribution box, room box

**Feeder**:
The cable that carries one circuit from the main board to the first room junction box it serves.
_Avoid_: home run, supply cable

**Hub link**:
A cable that continues one circuit from one room junction box to the next room junction box.
_Avoid_: jumper, feeder extension

**Supply path**:
The cables a device needs to work: the **Feeder** and **Hub links** from the main board through each room junction box to the device's box, the chain from that box to the device, and for a light the cables to the switches that control it.
_Avoid_: home run, circuit trace, feed path

**Dedicated circuit**:
A **Circuit** that serves exactly one load.
_Avoid_: heavy-load circuit, single-load circuit

**Direct connection**:
A cable from the main board straight to one device, bypassing any **Room junction box**.
_Avoid_: heavy-load cable, home run, direct cable

**Design load**:
The power in watts the tool assumes for one device when checking a circuit, phase or main fuse.
_Avoid_: rated power, consumption, wattage

**Diversity factor**:
The share of a circuit's **Design load** assumed to run at the same time (HU: egyidejűségi tényező).
_Avoid_: simultaneity factor, demand factor, utilisation

**Continuous load**:
A device counted at its full **Design load**, with no **Diversity factor** applied.
_Avoid_: permanent load, base load

**Upstream drop**:
The voltage drop assumed between the meter and the main board, added to every circuit's calculated drop.
_Avoid_: supply drop, feeder drop

**Supply cable**:
The cable from the meter to the main board (out of scope for v1).
_Avoid_: feeder, main feeder

**Meter**:
One metered supply into the main board, with its own tariff, phases and main fuse; every project has a main Meter and may add others (e.g. a night-tariff Meter for a boiler, an H-tariff Meter for a heat pump).
_Avoid_: supply, tariff, section

**RCD group**:
The **Circuits** protected together by one RCD.
_Avoid_: FI group, RCD bank

**Opening**:
A door or window set into a **Wall face**, cutting through the whole **Wall** it lies in; a double door or window is two Openings side by side.
_Avoid_: hole, gap, aperture

**Wall face**:
A straight line the user draws along one visible surface of a wall, inner or outer.
_Avoid_: wall line, edge, contour

**Wall**:
The solid band where two paired **Wall faces** overlap, whose thickness is the distance between them.
_Avoid_: partition (use only for interior walls in prose), wall segment

**Room divider**:
A drawn line, straight or with corners, that separates two rooms where no wall exists, e.g. between an open-plan kitchen and living room; it runs from one Wall face or Room divider to another.
_Avoid_: virtual wall, open edge

**Room type**:
The category of a room from a fixed list (kitchen, dining, living, bedroom, bathroom, wc, hallway, stairs, pantry, office, utility, laundry, closet, workshop, garage, shed, outdoor, other) that drives circuit grouping and special-location rules.
_Avoid_: room kind, room category, usage

**Outdoor area**:
Everything outside the outer **Wall faces** of a Level: one per Level, never drawn, holding the devices mounted on outer faces.
_Avoid_: exterior, garden zone, terrace (as a separate area)

**Underlay**:
A plan image the user traces over, one per level, shown beneath the drawing at adjustable opacity.
_Avoid_: background, image layer, blueprint

**Calibration**:
Two points the user clicks on a known edge of an **Underlay**, plus the real length between them, which set the image's scale.
_Avoid_: scaling, reference line

**Alignment point**:
A point the user clicks on an **Underlay** image, on a feature the plans of several Levels share (such as a stairwell corner); aligning puts one **Underlay**'s point on top of another's.
_Avoid_: anchor, reference point, registration mark

**Check measurement**:
A second known edge measured after **Calibration** to verify the scale; more than 2% off raises a **Warning**.
_Avoid_: verification line, second calibration

**Eave face**:
An outer **Wall face** of the top Level that carries a roof eave; the other outer faces are gable ends. The tool proposes them, the outer faces along the building's long sides, and the user may change them: picking or unpicking one makes them **Locked**.
_Avoid_: eave line, gutter edge

**Knee wall height**:
The clear height of the attic at its **Eave faces**, measured from the attic cable plane.
_Avoid_: eave height, jamb wall

**Headroom**:
The clear height between the attic cable plane and the underside of the roof at a point, shown in three bands (< 0.5 m, 0.5–1.2 m, > 1.2 m).
_Avoid_: clearance, attic height

**Floor thickness**:
The height of the floor build-up between a Level's floor and the ceiling of the Level below; for the attic, from the top Level's ceiling to the attic cable plane.
_Avoid_: slab height, floor height (reads as the elevation)

**Cross-section**:
The conductor area of a cable in mm² (e.g. 1.5, 2.5).
_Avoid_: diameter, gauge, size

**Sheathed cable**:
A cable whose insulated cores share an outer sheath (MBCu, sold as NYM-J): the default for every cable, because it is double insulated.
_Avoid_: NYM (alone), multicore, cord

**Single cores**:
Separate insulated wires (MCu, sold as H07V-U), one per role, pulled together in one **Conduit**; used only where the user chooses them for a cable.
_Avoid_: wires, strands, singles

**Conduit**:
The rigid PVC pipe every cable runs in, in the attic (medium duty, MÜ I) and in the walls (MÜ II, or MÜ III if the project says so); it follows the routes, so cables that share a run share one conduit, sized by its inner diameter.
_Avoid_: tube, corrugated pipe, gégecső, duct

**Socket**:
A socket device in one device box, with 1–4 gangs.
_Avoid_: receptacle, plug, outlet (an outlet is one gang)

**Outlet**:
One gang of a **Socket**, the unit a plug goes into.
_Avoid_: socket, point, dugalj (in English text)

**Socket chain**:
A sequence of sockets on one circuit, wired socket to socket, that starts at a room junction box.
_Avoid_: loop, ring, daisy chain, radial

**Light chain**:
A sequence of lights on one switched output, wired light to light through the fittings' terminals, that starts at a room junction box.
_Avoid_: lighting loop, daisy chain

**Switched line**:
The conductor that carries the line from a switch back to the lights it controls (role `Ls`).
_Avoid_: switch leg, return, switch wire

**Switched output**:
One **Switched line** together with the **Light chain** it controls; one or more switches may control it.
_Avoid_: lighting group, scene

**Traveler**:
A conductor that links two-way or intermediate switches controlling the same **Switched output**.
_Avoid_: strapper, messenger, runner

**Gang**:
One independent switch in a switch device; a 2-gang switch controls two **Switched outputs**. Each gang is on one **Switched output** at most.
_Avoid_: rocker, button, channel, pole (a pole is a breaker's)

**Switch link**:
Which lights a switch **Gang** turns on. The tool proposes gang 1 of every switch to all lights in its room that no locked link holds; gangs 2 and up start unlinked. A link the user changes is locked.
_Avoid_: switch assignment, switch mapping, binding

**Add switch**:
The one-click fix for a light no switch turns on: it places a switch beside the light's room door at 1050 mm, linked to the light (no door: the wall nearest the entrance; an outdoor light: inside, beside the entrance).
_Avoid_: auto-switch, quick switch

**Impulse relay**:
A DIN-rail relay that toggles a **Switched output** each time any of its parallel pushbuttons is pressed.
_Avoid_: latching relay, step relay, bistable relay

**Pushbutton line**:
The conductor that carries the pushbutton signal back to an **Impulse relay** coil (role `Lp`).
_Avoid_: control wire, signal wire

**Switch cable**:
The cable from a room junction box to a switch.
_Avoid_: switch drop, switch loop (drop is a **Route leg** kind)

**Conductor**:
One core of a cable, with its role (L, L1–L3, N, PE, Ls, Lp, Traveler) and colour; derived from the cable's type, never saved. A **Spare core** is a Conductor with no role.
_Avoid_: wire (alone), strand, lead

**BOM**:
The bill of materials, derived from the plan and shown on its own tab as one page that reads like the printout: cable pieces, **Conduit** per **Segment**, boxes and devices, **Joints**, protection, **Drill points**, **Segments**.
_Avoid_: parts list, shopping list (that is page 1 of the print), materials list

**Circuits page**:
The one page, a main tab, that shows every **Circuit** with its protection: a board strip per **Meter** on top, **Circuit** cards below, and a docked Inspector.
_Avoid_: Circuit list, Circuit diagram, board view

**Board strip**:
The top of the **Circuits page**, one per **Meter**: its main switch and SPD, each RCD as a bracket of **Circuit** chips, and phase bars against the main fuse.
_Avoid_: board layout, DIN rail view

**Joint**:
A point where conductors of one role on one **Circuit** are connected, either by Wago connectors in a box or at a device's terminals.
_Avoid_: splice, connection, termination

**Device box**:
The box behind a wall device (socket, switch, wall light), derived from the device and never placed by the user. A **Deep box** when it holds Wagos (mid-chain); a **Connection box** for a hardwired appliance.
_Avoid_: back box, flush box, pattress

**Device group**:
Two or more wall or exterior-wall devices of any kind but the main board (sockets, switches, wall lights, appliances) on one spot of one **Wall face**, such as a switch above a socket, a wall light above a switch, or sockets side by side in one frame. Its members stay ordinary devices, each with its own type, **Gangs**, **Circuit** and **Device box**; the group says where they sit (**Horizontal** or **Vertical**).
_Avoid_: cluster, combo, gang (a **Gang** is one switch of a switch device), multi-socket

The Inspector's **Device group** section sets its **Alignment** (Horizontal or Vertical: switching lays the members out again from the first member, which stays put; Vertical lifts a member whose box would hit the one below it to one box above that one), edits each member's catalog type and height (one shared height when Horizontal, one per member when Vertical), deletes one member (the others stay where they are; a group left with one is a plain device again), and **Ungroup**s it: every member stays where it is as a plain device. A member's Edit opens that device's own editor (its **Gangs**, design load, IP rating…) with a back button to the group, the whole group still selected. On the plan the selected group is drawn expanded, one icon per member even when they are all the same kind; a click on a member's icon there opens its own editor the same way, and marks it.

**Horizontal**:
A **Device group** whose members sit side by side along the face at one height, one box (71 mm) apart, and take up to 5 positions, one per box: a socket or switch one per **Gang**, any other member (a wall light, an appliance) its one box. Its inserts share one **Frame**, which counts only their positions.
_Avoid_: row, side-by-side group

**Vertical**:
A **Device group** whose members sit on one line (one offset along the face), each at its own height, no two closer than one box.
_Avoid_: column, stack

**Frame**:
What holds the inserts (socket, switch) on the wall, bought on its own BOM row by its number of positions (one per **Gang**) while the inserts are rows of their own. Every insert sits in a frame: a plain socket or switch has a frame of its gangs, a socket-ending appliance (a dishwasher) one for its socket; a **Horizontal** group has one frame for all its inserts; **Vertical** members whose boxes touch (heights exactly one box, 71 mm, apart) share one vertical frame, the others get one each. A wall light or hardwired appliance has no frame.
_Avoid_: cover plate, faceplate, surround

**Same kind**:
Two devices of the same device kind (socket, switch, light, appliance), whatever their gangs or catalog type. Placing a device by one of the same kind starts a **Horizontal** group; by one of another kind, a **Vertical** group.
_Avoid_: same type (a type is one catalog entry)

**Deep box**:
A **Device box** deep enough to hold Wago **Joints**, used for a device in the middle of a chain.
_Avoid_: junction box (that is the **Room junction box**)

**Connection box**:
The **Device box** where a hardwired appliance is connected on terminals.
_Avoid_: outlet box, fused spur

**Spare core**:
A core of a cable that carries no role, because the chosen cable type has more cores than its conductors need.
_Avoid_: reserve wire, unused conductor

**Fill ratio**:
The share of a conduit's inner area taken by the outer area of the cables in it.
_Avoid_: conduit fill, occupancy, kitöltöttség (in English text)

### Routing

**Trunk area**:
A user-drawn attic region where the router prefers to run cables (lower cost), e.g. along the eaves near the walls; "Trunk" alone means the same.
_Avoid_: corridor, cable zone (zone is reserved for wall zones), backbone

**Keep-out area**:
A user-drawn attic region the router must not use, e.g. a chimney or hatch.
_Avoid_: obstacle, forbidden zone, no-go area

**Avoid area**:
A user-drawn attic region the router crosses only when there is no other way, with as few and as short **Crossings** as possible, e.g. a walkway.
_Avoid_: soft keep-out, penalty zone

**Crossing**:
The place where a cable's route passes through an **Avoid area**.
_Avoid_: pass-through, bridge

**Wall zone**:
A band of wall where cables may run, sized after DIN 18015-3 (horizontal 15–45 cm below the ceiling and above the floor; vertical 10–30 cm beside corners and openings).
_Avoid_: installation zone, chase, channel

**Drop**:
A vertical **Route leg** from the attic down through a ceiling **Drill point** into a wall or to a ceiling device; on a house with several Levels it may continue down a Wall that stands on a Wall of the Level below.
_Avoid_: riser, down-run, switch drop

**Device stub**:
A vertical line straight above or below a device, used as the device's own **Wall zone** when the device sits outside the standard zones.
_Avoid_: spur, tail, branch

**Ceiling run**:
A straight run across the ceiling of a Level with another Level above it, from the upper **Wall zone** to a ceiling device (a light, a smoke detector) or between ceiling devices, used where no attic is above.
_Avoid_: ceiling zone, slab route

**Drill point**:
A hole through a ceiling, floor, partition wall or exterior wall where one or more cables pass.
_Avoid_: penetration, drill hole, bore

**Waypoint**:
A locked point a single cable's route must pass through, created by dragging a run (each cable on it gets its own Waypoint, or only one cable with Alt) in the attic plane or the wall zone. A Waypoint at the ceiling, tied to one end of the cable, moves that end's **Drop** and so its **Drill point**.
_Avoid_: via point, anchor

**Route leg**:
One piece of a single cable's route, of one kind: in the attic, a **Drop**, along a **Wall zone**, a **Device stub** or a **Ceiling run**; a route is its legs in order.
_Avoid_: segment (taken by **Segment**), route piece, stretch

**Segment**:
A stretch of route where the same set of cables lies together (in the attic, a **Crossing**, a **Drop**, a **Wall zone**, a **Device stub** or a **Ceiling run**), ending wherever a cable joins or leaves; each gets a number (#1, #2…; not S1, which is a socket **Circuit**), its own cable list and its own conduit suggestion.
_Avoid_: run (taken by **Ceiling run**), bundle, section, wall segment

**Route summary**:
The totals of a routing result (cable length, **Drill points**, share of attic cable inside **Trunk areas**) shown with the change since the previous result.
_Avoid_: score, stats, KPIs

**Re-optimize**:
A fresh split of every **Circuit group** and a full re-route of every cable, keeping **Locked** devices, **Waypoints** and **Room junction boxes**, whose result is shown beside the current routes with its gain so the user can accept or discard it.
_Avoid_: re-route all, optimise, refresh

### Planning

**Warning**:
A rule violation the tool reports without blocking the change.
_Avoid_: error, violation, issue

**Suggested fix**:
A single-click change attached to a **Warning** that resolves it; applying it makes the changed value **Locked**. Three fixes re-run a proposal instead: "Rebalance phases" locks nothing, "Split circuit" unlocks that **Circuit**'s devices and order, "Re-propose RCD groups" unlocks the groups. A **Warning** offers at most two.
_Avoid_: auto-fix, quick fix, correction

**Safety Warning**:
A **Warning** shown in red because the plan as drawn would be unsafe to build: breaker too big for the cable, missing 30 mA RCD, main fuse exceeded, IP rating too low, no catalog cable for the load. All other **Warnings** show in amber.
_Avoid_: error, critical warning

**Warnings list**:
Every **Warning** in the project in one place, opened from the top bar on any screen, **Safety Warnings** first; picking one selects its objects on the screen that shows them.
_Avoid_: problems panel, issues list

**Unverified rule**:
A rule whose source reference has not yet been checked against the standard; the user confirms it per project, and until then its **Warnings** carry an "Unverified" mark.
_Avoid_: draft rule, unconfirmed check

**Proposal**:
A placement or route the tool suggests and the user may change.
_Avoid_: suggestion, default layout

**Locked**:
The state of an object or value the user has moved, set or fixed by hand, which the tool keeps unchanged when it proposes again; a closed padlock shows it, and unlocking hands it back to the **Proposal**.
_Avoid_: pinned, frozen, manual

### Project

**Working state**:
The editable current plan of a project.
_Avoid_: draft, current version, HEAD

**Snapshot**:
A named, read-only saved copy of the whole plan that the user can return to; each records the snapshot it came from.
_Avoid_: pin, tag, checkpoint, version (alone)

## Relationships

- The user draws **Wall faces** only; the tool pairs parallel faces 5–70 cm apart into a **Wall** and measures its thickness
- A **Wall face** may pair with several faces along its length, one **Wall** per overlapping stretch; where two candidates overlap, the nearest wins
- A stretch of a **Wall face** with no partner is a **Wall** of unknown thickness: it raises a **Warning** and uses the project default thickness until fixed, unless it lies inside another **Wall** (a corner or T-junction)
- A room is the smallest closed loop of inner **Wall faces** and **Room dividers** around a point the user clicks; cables never run in a **Room divider**; a rectangle tool draws such a loop and its room in one step
- Rooms on one Level never overlap; a room inside another room is a hole in the outer room
- A room follows its loop when **Wall faces** or **Room dividers** move; when its loop no longer closes it keeps its last outline and raises a **Warning**
- A **Room divider** drawn across a room splits it: the user picks which part stays the room (the larger part is preselected), the other part becomes a new room of the same **Room type**
- Two rooms merge only after the user confirms and picks which one to keep; the other room's devices move to the kept room
- The gap between the two faces of a **Wall** is never a room; an enclosed region with no room raises no **Warning**
- Every room has exactly one **Room type** and a free-text name, suggested from the type and numbered only when the type repeats ("Bedroom 1", "Bedroom 2"); a name the user typed is never renamed, and numbers are never reused
- Circuit grouping uses the **Room type**, never the room name
- Each **Circuit group** lists a device kind and the **Room types** it covers; it produces one or more **Circuits** (split when a limit is exceeded, rooms kept together)
- A split fills **Circuits** room by room in Feeder / **Hub link** order; a room is split only when it alone exceeds a limit
- A **Circuit** keeps its devices while it stays within its limits; only **Re-optimize** regroups Circuits that are within them
- A device on an exterior wall face belongs to its Level's **Outdoor area**, fed through the wall from an indoor box
- Each Level has exactly one **Outdoor area**; it is never drawn, split or deleted
- A device's mount follows from where it is placed: on an inner **Wall face** it is a wall device, on an outer face an exterior-wall device, elsewhere in a room a ceiling device; each catalog type lists the mounts it allows
- A wall device is attached to one **Wall face** at an offset and a height above the floor, and moves with that face; placed or dragged over an **Opening** it goes 20 cm above the Opening's head (a light over a door), or below a window's sill when the head is too close to the ceiling, and is refused when neither fits; ending up inside one after a later edit raises a **Warning**
- A device belongs to the room it is in (a wall device: the room on its face's side); this is never picked by the user
- A wall device (any but the main board) placed within about 10 cm of another on the same **Wall face** joins its **Device group** (or starts one with it): a group it joins keeps its **Alignment** (**Horizontal** or **Vertical**); a new one is **Horizontal** for the **Same kind**, else **Vertical**; holding Alt places it apart
- A **Device group** has 2 or more members: a device left on its own is a plain device again, where it stands; clicking a member selects the whole group, and moving a member moves the whole group
- Dragging with Alt held pulls only the member pressed out of its **Device group**, as a plain device where it is dropped (Alt on a group's drawing takes the member, not a run beneath it); a plain wall device dragged within about 10 cm of another on a face joins it as placing does (refused when the frame is full or there is no free spot), and with Alt it is dropped apart
- A project has exactly one main board
- Every **Meter** feeds a part of the one main board; a **Circuit** belongs to exactly one **Meter** (the main Meter unless the user moves it), and phase balance and the main fuse check run per **Meter**
- Every **Circuit** sits in an **RCD group** or has its own RCBO; an **RCD group** holds **Circuits** of one **Meter** only
- Light **Circuits** never share an **RCD group** with the socket **Circuits** of the same rooms, so one trip never leaves a room both dark and without power
- A **Warning** is derived from the current plan alone: it disappears only when the plan no longer breaks its rule, and the user cannot dismiss it
- Voltage drop is checked from the assessed load current over the routed length plus box and board slack, never the cut waste; an unrouted cable is not checked
- Save and open failures are not **Warnings**
- The plan has a fixed origin; an **Underlay** is placed beneath the plan, and recalibrating or moving it never moves the origin
- Aligning an **Underlay** by its **Alignment point** is a button the user presses; it moves only the image, never the traced Wall faces, and an **Underlay** without a point is simply not aligned
- Recalibrating an **Underlay** after tracing either scales the traced plan with the image or keeps the plan and moves the image; replacing the image never scales the plan
- The attic belongs to the top Level; its roof is gable or flat, with one pitch and one **Knee wall height** for the whole house
- A top Level with outer **Wall faces** always has a roof, a 35° gable with a 300 mm **Knee wall height** until the user changes it; its **Eave faces** are a **Proposal** that follows wall edits until the user locks them
- **Headroom** rises from the **Knee wall height** at the nearest **Eave face** at the roof pitch; a flat roof has the **Knee wall height** everywhere

- A **Circuit** has one **Feeder** (more when the cores overflow; none for a **Direct connection**) and zero or more **Hub links**
- A **Circuit** may serve devices in more than one room
- Every **Direct connection** is a **Dedicated circuit**; a **Dedicated circuit** may still go through a **Room junction box**
- Each appliance type in the catalog sets default `dedicated` and `direct` flags and a default ending (socket or hardwired connection box); all three can be overridden per device
- A **Hub link** may run through the attic or through a wall zone between adjacent rooms
- A room has one **Room junction box** per **Cross-section** it uses (when the no-mixing preference is on), or one in total (when it is off)
- A **Room junction box** may hold joints of several **Circuits** of the same **Cross-section**
- A **Circuit** may have several **Socket chains** starting from the same **Room junction box**
- A circuit's assessed load = sum of **Continuous load** devices + **Diversity factor** × sum of the other devices' **Design load**
- A **Socket** has 1–4 **Outlets**; circuit limits count **Outlets**, the BOM counts **Sockets** by gang count
- A **Socket**'s **Design load** counts once, whatever its number of **Outlets**; lights count toward a circuit by load only
- A **Socket chain** may cross into an adjacent room without passing through that room's **Room junction box**
- Lights on one switched output form a **Light chain**; star wiring (one cable per light) is not offered in v1
- A **Switch cable** always carries L, PE, and one **Switched line** per gang; it also carries N when the project's neutral-at-switch preference is on (default: on)
- A **Switched output** with several switch points uses **Travelers** joined in the **Room junction box** by default (every switch has its own **Switch cable** to the box); an **Impulse relay** is the per-output alternative
- An **Impulse relay** sits on the main board's DIN rail and is counted in the BOM's protection section (there is no board layout)
- The **Feeder** and the **Hub links** on the way to the box that serves an **Impulse relay**'s lights carry one extra **Switched line** and one **Pushbutton line** for it
- A **Switched line** or **Travelers** that must reach another box of the same **Circuit** ride the **Feeder** and **Hub links** between the two boxes; two-way **Travelers** meet in the box of the lights they switch
- The core count of every cable is derived from the conductors it must carry, never entered by the user; the cable type is the catalog cable with the fewest cores that fits, in the **Circuit**'s **Cross-section**, and any extra cores are **Spare cores**
- Every cable is a **Sheathed cable** unless the user switches it to **Single cores**; the user may also choose a bigger cable type for one cable (either choice is locked); one with too few cores is kept and raises a **Warning**
- Every cable runs in a **Conduit**; there is no cabling under plaster
- When the cores exceed the largest catalog cable, the cable is split into parallel cables of the same kind, each with its own PE
- A switch whose **Gangs** work lights on two **Circuits** carries an L from each, and raises a **Warning**
- A **Joint** sits in a **Room junction box**, in a **Deep box** (mid-chain), or at device terminals (along a **Light chain**, last socket of a **Socket chain**, a switch, a **Connection box**); **Joints** of different **Circuits** are never combined, PE included
- A ceiling light has no **Device box**; a wall device has exactly one, whatever its gang count
- Room-level routes may use wall zones or the attic; each **Drill point** adds a fixed cost, so the attic is used only when it saves enough length
- A **Hub link** between adjacent rooms may pass a partition wall through a **Drill point**, costed like a ceiling **Drill point**
- A wall device is reached either by a **Drop** straight above it continuing as its **Device stub**, or along a horizontal **Wall zone** and then its **Device stub**; **Drill point** cost decides
- Restoring a **Snapshot** replaces the **Working state**; saving creates a new **Snapshot** whose parent is the one restored, so **Snapshots** form a tree and none is ever lost
- Cables are the only routed things; **Trunk areas**, **Avoid areas** and **Keep-out areas** only steer them and keep no tie to any cable
- Cables may run anywhere in the attic except **Keep-out areas**; inside a **Trunk area** they cost less. The project setting "Attic outside any area" decides the attic no area covers: Neutral (plain length cost, the default), Avoid (priced like an **Avoid area**), or Keep-out (never used, except the short way from the nearest **Trunk area** or **Avoid area** to each **Drop**, priced like a **Crossing**)
- To stop cables crossing an **Avoid area**, the user makes it a **Keep-out area**, or turns off the project setting "Allow Crossings of Avoid areas" to treat every **Avoid area** so; the router then goes around, or warns when no route exists
- **Waypoints** and **Room junction boxes** are the only routing locks; a **Waypoint** whose cable no longer exists is kept and raises a **Warning**
- Attic areas may overlap; where they do, the strongest kind applies: **Keep-out area** over **Avoid area** over **Trunk area**
- Attic areas belong to the top Level; adding a Level above moves them, with the roof, to the new top Level, where its **Eave faces** are proposed afresh
- A **Room junction box** position is proposed once, when the room first needs that box, and is **Locked** from then on; the user may drag it, or unlock it so the tool proposes again
- A **Wall** is **Locked** by default: editing **Wall faces** re-pairs only the **Walls** whose faces changed, and the user's thickness and material stay on every **Wall** whose faces remain
- A cable's route is a **Proposal**: it is kept as last routed, and any re-route of that cable may change it; the user steers it only through **Waypoints** and **Room junction boxes**
- Dragging a run of several cables gives each of them a **Waypoint** there

## Example dialogue

> **Dev:** "The 'Lighting — Bedrooms 1–3' **Circuit** — how many **Feeders** does it have?"
> **Domain expert:** "One. The **Feeder** lands in Bedroom 1's **Room junction box**, then **Hub links** carry it on to Bedroom 2 and Bedroom 3."

## Flagged ambiguities

- "feeder" was used for both the meter-to-board cable and the board-to-room cable — resolved: **Feeder** is board → first **Room junction box**; meter → board is the **Supply cable**.
- "heavy loads" mixed two ideas — resolved: **Dedicated circuit** (own breaker) and **Direct connection** (bypasses the room box) are separate.
- "ring" / "loop" was avoided for **Socket chain** — a ring final circuit (UK practice) is a different topology and is not supported.
- "pin" was proposed for saved plan versions — resolved: **Locked** is for objects the router must keep; saved versions are **Snapshots**.
- "Pinned" named what the user set by hand until Milestone 5 — resolved: **Locked**, everywhere (devices, boxes, **Walls**, **Switch links**, **Waypoints**, Circuit fields).
- "segment" named both one cable's piece of route (the saved routes) and the numbered shared stretch of the BOM — resolved: one cable's piece is a **Route leg**; **Segment** is only the shared stretch with its number (#1, #2…).
- "cable diameter" was used to mean conductor area — resolved: use **Cross-section** (mm²).
