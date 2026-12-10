import { WARNING_FIX_IDS, type WarningFix } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { en } from "../messages/en.ts";
import { fixLabel } from "./fixes.ts";

const fix = (id: string, params?: WarningFix["params"]): WarningFix => ({
  id,
  label: "engine text",
  ...(params === undefined ? {} : { params }),
  edit: { type: "reproposeRcdGroups" },
});

describe("fixLabel", () => {
  it("has text in the catalog for every fix the engine offers", () => {
    expect(WARNING_FIX_IDS.filter((id) => !(`warningFix.${id}` in en))).toEqual([]);
  });

  it("fills the fix's numbers and names into its text, never the engine's English", () => {
    expect(fixLabel(fix("use-breaker", { breaker: "B10" }))).toBe("Use B10");
    expect(fixLabel(fix("use-cross-section", { mm2: 2.5 }))).toBe("Use 2.5 mm²");
    expect(fixLabel(fix("add-to-rcd", { rcd: "RCD 2" }))).toBe("Add to RCD 2");
    expect(fixLabel(fix("set-ip", { ip: 44 }))).toBe("Set IP44");
    expect(fixLabel(fix("split-circuit"))).toBe("Split circuit");
  });

  it("names one Waypoint or several", () => {
    expect(fixLabel(fix("delete-waypoints", { count: 1 }))).toBe("Delete Waypoint");
    expect(fixLabel(fix("delete-waypoints", { count: 3 }))).toBe("Delete Waypoints");
  });
});
