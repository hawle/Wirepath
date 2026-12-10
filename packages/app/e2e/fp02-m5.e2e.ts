import { expect, test, type Page } from "@playwright/test";
import { cableCores, type Plan } from "@wirepath/engine";
import { EAVES, ROOF } from "./fp02House.ts";
import {
  AREAS,
  DEVICES,
  FINAL_WARNINGS,
  HAND_EDITS,
  IP_WARNINGS,
  RULE_WARNINGS,
  TRIGGERED_WARNINGS,
  WARNINGS,
} from "./fp02M5House.ts";
import {
  circuitOf,
  circuitsTab,
  clickFirstFix,
  closeWarnings,
  deviceIn,
  setDeviceFlags,
  expectNoFix,
  fixIpWarnings,
  shownWarnings,
} from "./m5Checks.ts";
import { routed } from "./helpers.ts";
import { traceFp02 } from "./houseTraces.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";
import {
  addOutdoorSwitch,
  attic,
  expected,
  newEmptyProject,
  placeDevices,
  placed,
  planOf,
  saveFixture,
  summary,
  warningsOf,
  openTrace,
  saveTrace,
} from "./m4Trace.ts";

/*
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): docs/fp-02.jpg traced again
 * through the UI (houseTraces.ts), with the devices, attic areas and hand edits of fp02M5House.ts,
 * then Milestone 4's acceptance run (m4Acceptance.ts). The finished plan, routes included, is the
 * engine fixture fixtures/m5/fp02-plan.json. The Milestone 4 spec (fp02-m4.e2e.ts) stays as it is.
 * Since #286 an ordinary run opens the saved trace (fixtures/traces/fp02-m5.plan.json) and runs the
 * acceptance checks on it; the `@trace` test below is the mouse trace that rewrites it, run on demand
 * (`pnpm e2e:trace`). It carries the routes the trace had, so the acceptance run starts where the trace did.
 * Milestone 5's own checks follow (#277, m5Checks.ts): the IP Warnings fixed, four trigger edits
 * (load over the breaker, too many Outlets, too few cores, switch on two Circuits), the first fixes,
 * the final list.
 */

// A tall window for the tall plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 1500, height: 2400 } });

/** What the traced house must be: the devices, the Warnings, the topology the trace leaves. */
const checks = (plan: Plan) => {
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Garage"]]);
  expect(warningsOf(plan)).toEqual(RULE_WARNINGS);
  // The Entry's two switches are one two-way output for its light.
  const entry = plan.spaces.find((s) => s.name === "Entry")!.id;
  const entryLight = plan.devices.find((x) => x.spaceId === entry && x.type === "light-ceiling")!.id;
  expect(plan.switchedOutputs.find((o) => o.lightIds.includes(entryLight))!.switches).toHaveLength(2);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);
};

/**
 * New circuit (Sockets) with the first `count` sockets of each room ticked in its dialog: they go
 * onto the new Circuit and are the user's there (Locked), as dragged devices are.
 */
async function newCircuitWith(page: Page, name: string, sockets: Record<string, number>) {
  await closeWarnings(page);
  await circuitsTab(page);
  await page.getByRole("button", { name: "New circuit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Circuit name" }).fill(name);
  for (const [room, count] of Object.entries(sockets)) {
    const boxes = dialog
      .getByRole("group", { name: room, exact: true })
      .getByRole("checkbox", { name: /^Socket( \d+)?$/ });
    // A ticked socket is named with where it moves from ("Socket 3 moves from S1"): the first unticked one.
    for (let i = 0; i < count; i++) await boxes.first().check();
  }
  await dialog.getByRole("button", { name: "Create circuit" }).click();
  await expect(dialog).toBeHidden();
  await routed(page);
}

/** Drag a device's symbol from its Circuit card onto another card, as the acceptance run's extra Circuit does. */
async function dragOnto(page: Page, room: string, symbol: string, card: string) {
  await circuitsTab(page);
  const target = page.getByRole("article", { name: new RegExp(card) });
  await page
    .getByRole("article")
    .filter({ hasNot: page.getByText(card, { exact: true }) })
    .getByRole("listitem", { name: room, exact: true })
    .getByRole("img", { name: symbol, exact: true })
    .first()
    .dragTo(target, { targetPosition: { x: 40, y: 12 } });
  await routed(page);
}

test(
  "fp-02, Milestone 5: open the saved trace, route it, accept it",
  { tag: "@timing" },
  async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await watchLongTasks(page);
    checks(await openTrace(page, "fp02", "m5"));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    await acceptance(page, testInfo, HAND_EDITS, WARNINGS);

    // Milestone 5 (#277): the IP Warnings first, each fixed with Set IP44.
    await fixIpWarnings(page, { count: IP_WARNINGS, unverified: true });

    // Load over the breaker: the oven and the dishwasher plugged into sockets (Dedicated circuit and
    // Direct cable unticked in the Inspector: a dedicated appliance's card is no drag source), the
    // Kitchen's sockets put on a Circuit of the user's own, then the oven and the dishwasher dragged
    // onto it. (The oven alone fits: a sockets Circuit's appliances count at the sockets' diversity,
    // and the proposal moves the unlocked devices off a Circuit over its limit, so only the user's
    // own devices can break it.)
    let plan = await planOf(page);
    for (const type of ["oven", "dishwasher"])
      await setDeviceFlags(
        page,
        deviceIn(plan, "Kitchen", type).id,
        ["Dedicated circuit", "Direct cable"],
        false,
      );
    const kitchen = "Kitchen sockets and appliances";
    await newCircuitWith(page, kitchen, { Kitchen: 4 });
    await dragOnto(page, "Kitchen", "Oven", kitchen);
    await dragOnto(page, "Kitchen", "Dishwasher", kitchen);
    plan = await planOf(page);
    const kitchenCircuit = plan.circuits.find((c) => c.name === kitchen)!;
    expect(kitchenCircuit.lockedDeviceIds).toHaveLength(6);

    // Too many Outlets: 7 bedroom sockets on one Circuit of the user's.
    const bedrooms = "All bedroom sockets";
    await newCircuitWith(page, bedrooms, {
      "Bed 1": 2,
      "Bed 2": 2,
      "Bed 3": 1,
      "Bed 4": 2,
    });
    plan = await planOf(page);
    const bedroomCircuit = plan.circuits.find((c) => c.name === bedrooms)!;
    expect(bedroomCircuit.lockedDeviceIds).toHaveLength(7);

    // Too few cores: the Kitchen–Dining two-way's Hub link (L, N, PE, Ls and 2 Travelers on a
    // 7-core cable) set to 3×1.5 by hand. Through the test hook: the Inspector offers only the
    // types that carry the cable's roles.
    const kitchenLight = deviceIn(plan, "Kitchen", "light-ceiling").id;
    const twoWay = plan.switchedOutputs.find((o) => o.lightIds.includes(kitchenLight))!;
    expect(twoWay.lightIds).toContain(deviceIn(plan, "Dining", "light-ceiling").id);
    const cores = cableCores(plan);
    const hubLink = plan.cables.find(
      (c) =>
        c.kind === "hub-link" &&
        c.circuitId === twoWay.circuitId &&
        cores.get(c.id)!.cores.some((x) => x.role === "traveler" && x.outputId === twoWay.id),
    )!;
    await page.evaluate(
      (cableId) => window.__wirepath!.edit({ type: "setCableType", cableId, typeId: "nym-j-3x1.5" }),
      hubLink.id,
    );

    // Switch on two Circuits: the Entry switch gets a second gang, which also turns on the Garage
    // light, on a Circuit of its own (L5). Through the test hook: the Circuit dialog's Switch links
    // grid lists only that Circuit's lights.
    const entrySwitch = deviceIn(plan, "Entry", "switch").id;
    const garageLight = deviceIn(plan, "Garage", "light-ceiling").id;
    expect(circuitOf(plan, garageLight).id).not.toBe(
      circuitOf(plan, deviceIn(plan, "Entry", "light-ceiling").id).id,
    );
    await page.evaluate(
      ({ entrySwitch, garageLight }) =>
        window.__wirepath!.edit({
          type: "batch",
          edits: [
            { type: "updateDevice", deviceId: entrySwitch, changes: { overrides: { gangs: 2 } } },
            { type: "setSwitchLink", deviceId: entrySwitch, gang: 2, lightIds: [garageLight] },
          ],
        }),
      { entrySwitch, garageLight },
    );
    expect(await shownWarnings(page)).toEqual(TRIGGERED_WARNINGS);

    // The fixes: Split circuit on each Circuit over its limit (it frees the user's devices, so
    // nothing is Locked afterwards); the cable and the switch have no fix.
    await expectNoFix(page, /Cable has too few cores/);
    await expectNoFix(page, /Switch on two Circuits/);
    await clickFirstFix(page, /Load over the breaker/, "Split circuit");
    await clickFirstFix(page, /Too many Outlets/, "Split circuit");
    plan = await planOf(page);
    for (const id of [...kitchenCircuit.lockedDeviceIds, ...bedroomCircuit.lockedDeviceIds])
      expect(plan.circuits.some((c) => c.lockedDeviceIds.includes(id))).toBe(false);
    expect(await shownWarnings(page)).toEqual(FINAL_WARNINGS);
  },
);

// The mouse trace: run by hand when the house's trace must be redone (E2E_TRACE=1, or the
// "e2e trace" workflow), it rewrites the saved trace and the engine fixture.
test(
  "fp-02, Milestone 5: trace it, place the devices and areas, route it, save the fixture",
  { tag: "@trace" },
  async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await watchLongTasks(page);
    await newEmptyProject(page);
    const d = await traceFp02(page);
    await placeDevices(page, d, DEVICES);
    await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
    await attic(page, d, ROOF, EAVES, AREAS);

    // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it
    // (the porch light is nearer the Garage door than the front door).
    expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Garage, /);

    const plan = await planOf(page);
    await page.screenshot({ path: testInfo.outputPath("fp02-m5.png") });
    testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
    checks(plan);
    await routed(page); // the routes are part of the saved trace
    saveTrace("fp02", "m5", await planOf(page));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
    saveFixture("fp02", finished, "m5");
  },
);
