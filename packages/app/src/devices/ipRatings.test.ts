import { describe, expect, it } from "vitest";
import { IP_CODES, ipLabel, ipMeaning, ipUse } from "./ipRatings.ts";

describe("IP ratings", () => {
  it("offers the 11 codes of the table, in order", () => {
    expect(IP_CODES).toEqual([20, 22, 23, 40, 43, 44, 54, 55, 64, 65, 66]);
  });

  it("gives each offered code a typical use", () => {
    for (const code of IP_CODES) expect(ipUse(code), `IP${code}`).toBeTruthy();
    expect(ipUse(44)).toBe("Bathroom (away from the mirror), covered terrace");
    expect(ipUse(50)).toBeNull();
  });

  it("explains the two digits", () => {
    expect(ipMeaning(44)).toBe("IP44: Dust: wire (≥ 1 mm) · Water: splashing water");
    expect(ipMeaning(20)).toBe("IP20: Dust: fingers (≥ 12 mm) · Water: none");
    expect(ipMeaning(66)).toBe("IP66: Dust: dust-tight · Water: powerful water jets");
  });

  it("explains every offered code, and a saved code outside the list when its digits are known", () => {
    for (const code of IP_CODES) expect(ipMeaning(code), `IP${code}`).not.toBeNull();
    expect(ipMeaning(50)).toBe("IP50: Dust: dust-protected · Water: none");
    expect(ipMeaning(17)).toBeNull();
    expect(ipLabel(50)).toBe("IP50");
  });
});
