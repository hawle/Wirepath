import { expect, test } from "@playwright/test";
import { circuitSummary, voltageDrops, type Plan } from "@wirepath/engine";
import { EAVES, LEVELS, ROOF } from "./fp03House.ts";
import {
  AREAS,
  FIRST_DEVICES,
  GROUND_DEVICES,
  HAND_EDITS,
  STAIRS_LINKS,
  RULE_WARNINGS,
  WARNINGS,
  FINAL_WARNINGS,
  IP_WARNINGS,
  TRIGGERED_WARNINGS,
} from "./fp03M5House.ts";
import {
  circuitOf,
  clickFirstFix,
  closeProjectSettings,
  closeWarnings,
  deviceIn,
  engineWarnings,
  expectLocked,
  expectNoFix,
  fixIpWarnings,
  pickChip,
  placeWallDevice,
  projectSettings,
  showCircuit,
  shownWarnings,
  typeInto,
} from "./m5Checks.ts";
import { routed } from "./helpers.ts";
import { traceFp03 } from "./houseTraces.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";
import {
  addOutdoorSwitch,
  attic,
  expected,
  linkSwitches,
  newEmptyProject,
  placed,
  planOf,
  saveFixture,
  summary,
  warningsOf,
  openTrace,
  saveTrace,
} from "./m4Trace.ts";

/*
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): docs/fp-03.png, the two-storey
 * house, traced again through the UI (houseTraces.ts), with the devices of both floors, the attic
 * areas on the First floor and the hand edits of fp03M5House.ts, then Milestone 4's acceptance run
 * (m4Acceptance.ts). The topology is the tool's proposal, plus the one link the device rule asks
 * for that a proposal cannot make: the stairs' switches, one per Level, switch both stair lights.
 * The finished plan, routes included, is the engine fixture fixtures/m5/fp03-plan.json. The
 * Milestone 4 spec (fp03-m4.e2e.ts) stays as it is.
 * Since #286 an ordinary run opens the saved trace (fixtures/traces/fp03-m5.plan.json) and runs the
 * acceptance checks on it; the `@trace` test below is the mouse trace that rewrites it, run on demand
 * (`pnpm e2e:trace`). It carries the routes the trace had, so the acceptance run starts where the trace did.
 * Milestone 5's own checks follow (#277, m5Checks.ts): the IP Warnings fixed, four trigger edits
 * (Meter without RCD, main fuse and phase imbalance, voltage drop, Cable core overflow), the first
 * fixes (Add to RCD n, Use 2.5 mm² on both lights Circuits, Rebalance phases), the final list, and
 * the 100 ms budget of a fix with the BOM open.
 */

const levelNamed = (plan: Awaited<ReturnType<typeof planOf>>, name: string) =>
  plan.levels.find((l) => l.name === name)!;

// A wide window for the wide plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 2400, height: 1400 } });

/** What the traced house must be: the devices, the Warnings, the topology the trace leaves. */
const checks = (plan: Plan) => {
  const groundLevel = levelNamed(plan, LEVELS.ground.name);
  const firstLevel = levelNamed(plan, LEVELS.first.name);
  expect(placed(plan, groundLevel.id)).toEqual([...expected(GROUND_DEVICES), ["switch", "wall", "Entry"]]);
  expect(placed(plan, firstLevel.id)).toEqual(expected(FIRST_DEVICES));
  expect(warningsOf(plan)).toEqual(RULE_WARNINGS);

  // The stair lights: each switched from both Levels.
  const inRoom = (name: string, type: string) => {
    const space = plan.spaces.find((s) => s.name === name)!.id;
    return plan.devices.find((x) => x.spaceId === space && x.type === type)!.id;
  };
  const stairSwitches = [inRoom("Staircase", "switch"), inRoom("Stairwell", "switch")].sort();
  for (const light of [inRoom("Staircase", "light-ceiling"), inRoom("Stairwell", "light-ceiling")]) {
    const switches = plan.switchedOutputs
      .filter((o) => o.lightIds.includes(light))
      .flatMap((o) => o.switches.map((s) => s.deviceId));
    expect([...new Set(switches)].sort()).toEqual(stairSwitches);
  }
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.atticAreas.every((a) => a.levelId === firstLevel.id)).toBe(true);
  expect(plan.cables.length).toBeGreaterThan(0);
};

test(
  "fp-03, Milestone 5: open the saved trace, route it, accept it",
  { tag: "@timing" },
  async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await watchLongTasks(page);
    checks(await openTrace(page, "fp03", "m5", LEVELS.first.name));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    await acceptance(page, testInfo, HAND_EDITS, WARNINGS);

    // Milestone 5 (#277): the IP Warnings first, each fixed with Set IP44.
    await fixIpWarnings(page, { count: IP_WARNINGS, unverified: true });

    // Meter without RCD: an AC unit placed in Bed 1 (the Device tool), on a new H-tariff Meter
    // (Project settings → Supply; its Circuit moved in the Circuit's Inspector), set to No RCD.
    let plan = await planOf(page);
    const socket = deviceIn(plan, "Bed 1", "socket");
    if (!("wallFaceId" in socket)) throw new Error("a socket is on a Wall face");
    const face = plan.wallFaces.find((f) => f.id === socket.wallFaceId)!;
    const faceLength = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    const along = socket.offsetMm + (socket.offsetMm + 900 < faceLength ? 700 : -700);
    const room = plan.spaces.find((x) => x.id === socket.spaceId)!;
    if (room.kind === "outdoor") throw new Error("Bed 1 is a room");
    await placeWallDevice(page, "AC unit", face, along, room);
    plan = await planOf(page);
    const acUnit = deviceIn(plan, "Bed 1", "ac-unit");
    const supply = await projectSettings(page, "Supply");
    await supply.getByRole("button", { name: "Add the H-tariff Meter" }).click();
    await closeProjectSettings(page);
    const ac = circuitOf(await planOf(page), acUnit.id);
    await (
      await showCircuit(page, ac.id)
    )
      .getByRole("combobox", { name: "Meter" })
      .selectOption({ label: "H-tariff" });
    await routed(page);
    const acLabel = (await planOf(page)).circuits.find((c) => c.id === ac.id)!.label;
    await pickChip(page, new RegExp(`^${acLabel} 30 mA: `), "No RCD");
    expect((await planOf(page)).circuits.find((c) => c.id === ac.id)).toMatchObject({
      meterId: "h-tariff",
      rcd: "none",
    });

    // Main fuse exceeded and Phase imbalance: the main fuse raised to 32 A (Project settings →
    // Supply), so the untouched house passes it, then the main Meter's appliances Locked onto L1
    // until it fails (the phase chip, or the padlock when one is on L1 already). The AC unit stays on
    // its H-tariff Meter.
    const fuse = await projectSettings(page, "Supply");
    await typeInto(fuse.getByRole("textbox", { name: "Main Meter: main fuse" }), "32");
    await closeProjectSettings(page);
    expect((await planOf(page)).meters.find((m) => m.id === "main")!.mainFuseA).toBe(32);
    expect(await shownWarnings(page)).not.toContainEqual(expect.stringMatching(/^main-fuse-exceeded/));
    plan = await planOf(page);
    const appliances = plan.circuits.filter((c) => {
      const feeds = circuitSummary(plan, c.id)?.feeds;
      return c.meterId === "main" && c.phase !== undefined && (feeds === "dedicated" || feeds === "direct");
    });
    expect(appliances.length).toBeGreaterThanOrEqual(2);
    for (const appliance of appliances) {
      const now = (await planOf(page)).circuits.find((c) => c.id === appliance.id)!;
      if (now.phase === 1)
        await (
          await showCircuit(page, now.id)
        )
          .getByRole("button", { name: "Lock the Phase", exact: true })
          .click();
      else await pickChip(page, new RegExp(`^${now.label} phase: L[23]$`), "L1");
      await routed(page);
      await expectLocked(page, now.id, "Phase");
    }
    expect(await shownWarnings(page)).toContainEqual(
      expect.stringMatching(/^main-fuse-exceeded: .* on 32 A$/),
    );

    // Voltage drop: the lights' drop limit lowered in Project settings → Rules until the longest
    // lighting Circuit the untouched house leaves under 3 % fails (between it and the next).
    plan = await planOf(page);
    const lights = [...voltageDrops(plan).values()]
      .filter((d) => d.limitKind === "lights" && d.totalPercent !== null && d.totalPercent <= 3)
      .sort((a, b) => b.totalPercent! - a.totalPercent!);
    const [longest, next] = [lights[0]!, lights[1]!];
    expect(longest.totalPercent! - next.totalPercent!).toBeGreaterThan(0.02);
    const limit = ((longest.totalPercent! + next.totalPercent!) / 2).toFixed(2);
    const rules = await projectSettings(page, "Rules");
    await typeInto(rules.getByRole("textbox", { name: "Drop limit, lights (%)" }), limit);
    await closeProjectSettings(page);
    const dropLabel = (await planOf(page)).circuits.find((c) => c.id === longest.circuitId)!.label;

    // Cable core overflow: the stair lights (switched from both floors) set to Impulse relay through
    // the test hook (no UI sets it in Milestone 5), then the Circuit's other two-way lights, until the
    // pushbuttons' lines overflow the Circuit's Feeder.
    plan = await planOf(page);
    const stairLight = deviceIn(plan, "Stairwell", "light-ceiling").id;
    const stairs = plan.switchedOutputs.find((o) => o.lightIds.includes(stairLight))!;
    const relays = [
      stairs,
      ...plan.switchedOutputs
        .filter((o) => o.circuitId === stairs.circuitId && o !== stairs && o.switches.length >= 2)
        .sort((a, b) => a.id.localeCompare(b.id)),
    ];
    const feederOverflow = (p: Plan) =>
      engineWarnings(p).some((w) => w.startsWith("cable-core-overflow: Cable core overflow: the Feeder"));
    for (const output of relays) {
      await page.evaluate(
        (outputId) =>
          window.__wirepath!.edit({ type: "setSwitchedOutputMode", outputId, mode: "impulse-relay" }),
        output.id,
      );
      await routed(page);
      if (feederOverflow(await planOf(page))) break;
    }
    expect(feederOverflow(await planOf(page))).toBe(true);
    expect(await shownWarnings(page)).toEqual(TRIGGERED_WARNINGS);

    // The fixes. Meter without RCD: Add to RCD n, its 30 mA choice Locked.
    await expectNoFix(page, /Main fuse exceeded/);
    await expectNoFix(page, /Cable core overflow: the Feeder/);
    await clickFirstFix(page, /The H-tariff Meter has no RCD/, /^Add to RCD \d+$/);
    await expectLocked(page, ac.id, "30 mA");

    // Voltage drop: Use 2.5 mm², its Cross-section Locked, clicked with the BOM tab open: the edit,
    // the Warnings and the BOM it recomputes keep every main-thread task under 100 ms.
    await closeWarnings(page);
    await page.getByRole("tab", { name: "BOM" }).click();
    const longestTask = await clickFirstFix(page, `Voltage drop on ${dropLabel}:`, "Use 2.5 mm²");
    testInfo.annotations.push({
      type: "fix with the BOM open",
      description: `${Math.round(longestTask)} ms`,
    });
    console.log(testInfo.title, "fix with the BOM open: longest task", Math.round(longestTask), "ms");
    expect(longestTask).toBeLessThan(100);
    await expectLocked(page, longest.circuitId, "Cross-section");
    expect((await planOf(page)).circuits.find((c) => c.id === longest.circuitId)!.crossSectionMm2).toBe(2.5);

    // The untouched L2's drop: Use 2.5 mm² too, Locked.
    const l2 = (await planOf(page)).circuits.find((c) => c.label === "L2")!;
    await clickFirstFix(page, "Voltage drop on L2:", "Use 2.5 mm²");
    await expectLocked(page, l2.id, "Cross-section");
    // Its cables move to the rooms' 2.5 mm² boxes, so the Waypoints on the old ones have no cable.
    const orphans = async () =>
      (await shownWarnings(page)).filter((w) => w.startsWith("waypoint-has-no-cable")).length;
    expect(await orphans()).toBe(4);

    // Phase imbalance: Rebalance phases moves the unlocked Circuits only; the appliances stay Locked on L1.
    await clickFirstFix(page, /Phases of the Main Meter differ/, "Rebalance phases");
    expect(await orphans()).toBe(4);
    for (const appliance of appliances) {
      await expectLocked(page, appliance.id, "Phase");
      expect((await planOf(page)).circuits.find((c) => c.id === appliance.id)!.phase).toBe(1);
    }
    expect(await shownWarnings(page)).toEqual(FINAL_WARNINGS);
    await closeWarnings(page);
  },
);

// The mouse trace: run by hand when the house's trace must be redone (E2E_TRACE=1, or the
// "e2e trace" workflow), it rewrites the saved trace and the engine fixture.
test(
  "fp-03, Milestone 5: trace both floors, place the devices and areas, link the stairs, route it, save the fixture",
  { tag: "@trace" },
  async ({ page }, testInfo) => {
    test.setTimeout(360_000);
    await watchLongTasks(page);
    await newEmptyProject(page);

    const first = await traceFp03(page, { ground: GROUND_DEVICES, first: FIRST_DEVICES });
    await attic(page, first, ROOF, EAVES, AREAS);

    // Two-way across the Levels: each stairs switch turns on the other floor's stair light too.
    await linkSwitches(page, /^Edit L\d+\b.*Living\/Bath/, STAIRS_LINKS);

    // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it.
    expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Entry, /);

    const plan = await planOf(page);
    await page.screenshot({ path: testInfo.outputPath("fp03-m5.png") });
    testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
    checks(plan);
    await routed(page); // the routes are part of the saved trace
    saveTrace("fp03", "m5", await planOf(page));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
    saveFixture("fp03", finished, "m5");
  },
);
