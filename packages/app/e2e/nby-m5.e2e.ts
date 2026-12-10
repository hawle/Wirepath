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
 * to review. The user adds NBY's Meters in #278 (main, H-tariff, Night), and #279 updates this list.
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
  // The default main Meter is 3 × 25 A (#270); NBY's appliances put 6.4 kW on L1 (27.7 A), with
  // no diversity between Circuits (research §3.2). NBY's own Meters come in #278.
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
    expect(await shownWarnings(page)).toEqual(WARNINGS);

    await fixIpWarnings(page, { count: WARNINGS.length - FINAL_WARNINGS.length, unverified: true });
    expect(await shownWarnings(page)).toEqual(FINAL_WARNINGS);
  },
);
