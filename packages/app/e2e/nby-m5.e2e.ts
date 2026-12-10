import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import type { Plan } from "@wirepath/engine";
import { only2d, openStartScreen, openZip, routed } from "./helpers.ts";
import { watchLongTasks } from "./m4Acceptance.ts";
import { fixIpWarnings, shownWarnings } from "./m5Checks.ts";
import { planOf } from "./m4Trace.ts";

/*
 * Milestone 5's acceptance test on the user's own house, "NBY" (#277, PRD #256 "Acceptance test"):
 * fixtures/houses/nby.plan.json, drawn by the user over docs/fp-04.png, opened as a .zip with no
 * trigger edit. Its list starts with the 11 IP Warnings (the Bathroom light and switch; the
 * Workshop's 3 lights, 2 switches and 4 sockets), each fixed with Set IP44; the rest is for the user
 * to review. NBY has its three Meters (#278/#279): main 3 × 25 A, Night 1 × 16 A with the boiler
 * beside the washing machine, H-tariff 3 × 25 A with an AC unit in the Living room and each Bedroom.
 */

test.use({ viewport: { width: 1600, height: 1000 } });

const IP = (device: string, room: string, type: string) =>
  `ip-rating-by-room-type: IP rating too low: ${device} in ${room} is IP20, needs IP44 (${room} ${type})`;

/** The Warnings NBY opens with: the IP Warnings first, then the untouched proposal's own. */
const WARNINGS: readonly string[] = [
  IP("Ceiling light", "Bathroom", "light-ceiling"),
  IP("Ceiling light", "Workshop", "light-ceiling"),
  IP("Ceiling light", "Workshop", "light-ceiling"),
  IP("Ceiling light", "Workshop", "light-ceiling"),
  IP("Socket", "Workshop", "socket"),
  IP("Socket", "Workshop", "socket"),
  IP("Socket", "Workshop", "socket"),
  IP("Socket", "Workshop", "socket"),
  IP("Switch", "Bathroom", "switch"),
  IP("Switch", "Workshop", "switch"),
  IP("Switch", "Workshop", "switch"),
  // The main Meter is 3 × 25 A (#270); NBY's appliances put 6.4 kW on L1 (27.7 A), with no
  // diversity between Circuits (research §3.2). The AC units and the boiler are on their own Meters,
  // which stay within their fuses (H-tariff L1 21.7 A on 25 A, Night 8.7 A on 16 A).
  "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 27.7 A on 25 A",
];

/** After the IP fixes: the untouched proposal's own Warnings, for the user to review. */
const FINAL_WARNINGS = WARNINGS.filter((w) => !w.startsWith("ip-rating-by-room-type"));

test(
  "NBY, Milestone 5: open the saved plan, route it, fix the IP Warnings",
  { tag: "@timing" },
  async ({ page }) => {
    test.setTimeout(120_000);
    await watchLongTasks(page);
    const text = readFileSync(new URL("./fixtures/houses/nby.plan.json", import.meta.url), "utf8");
    const images = [...new Set((JSON.parse(text) as Plan).underlays.map((u) => u.file))];
    expect(images).toEqual(["fp-04.png"]);
    await openStartScreen(page);
    await openZip(page, {
      name: "nby.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(
        zipSync({
          "plan.json": Buffer.from(text),
          ...Object.fromEntries(
            images.map((name) => [name, readFileSync(new URL(`../../../docs/${name}`, import.meta.url))]),
          ),
        }),
      ),
    });
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await only2d(page);
    await routed(page);

    // Every cable routed: no No route found, so no attic Headroom to set.
    const plan = await planOf(page);
    expect(plan.routes.map((r) => r.cableId).sort()).toEqual(plan.cables.map((c) => c.id).sort());

    // Its three Meters: the AC units on H-tariff, the boiler on Night, each Meter Locked by hand.
    expect(plan.meters).toEqual([
      { id: "main", phases: 3, mainFuseA: 25 },
      { id: "night", phases: 1, mainFuseA: 16 },
      { id: "h-tariff", phases: 3, mainFuseA: 25 },
    ]);
    const meterOf = (type: string) =>
      plan.devices
        .filter((d) => d.type === type)
        .map((d) => {
          const room = plan.spaces.find((s) => s.id === d.spaceId)?.name;
          const circuit = plan.circuits.find((c) => c.deviceIds.includes(d.id));
          return `${room}: ${circuit?.meterId}${circuit?.lockedFields.includes("meter") ? " (Locked)" : ""}`;
        })
        .sort();
    expect(meterOf("ac-unit")).toEqual([
      "Bedroom #1: h-tariff (Locked)",
      "Bedroom #2: h-tariff (Locked)",
      "Bedroom #3: h-tariff (Locked)",
      "Living room: h-tariff (Locked)",
    ]);
    expect(meterOf("boiler")).toEqual(["Bathroom: night (Locked)"]);
    expect(plan.rcdGroups.map((g) => `${g.name}: ${g.meterId}`)).toEqual([
      "RCD 1: main",
      "RCD 2: main",
      "RCD 3: main",
      "RCD 4: night",
      "RCD 5: h-tariff",
    ]);
    expect(await shownWarnings(page)).toEqual(WARNINGS);

    await fixIpWarnings(page, { count: WARNINGS.length - FINAL_WARNINGS.length, unverified: true });
    expect(await shownWarnings(page)).toEqual(FINAL_WARNINGS);
  },
);
