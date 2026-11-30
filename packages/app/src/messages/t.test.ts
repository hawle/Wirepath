import { describe, expect, it } from "vitest";
import { t } from "./t.ts";

describe("t", () => {
  it("returns the English text of a key", () => {
    expect(t("app.name")).toBe("Wirepath");
  });

  it("fills {placeholders} from the params", () => {
    expect(t("canvas.roomArea", { area: "12.5" })).toBe("12.5 m²");
  });

  it("leaves a placeholder alone when its param is missing", () => {
    expect(t("canvas.roomArea")).toBe("{area} m²");
  });

  it("fails typecheck for a key that is not in the catalog", () => {
    // `pnpm typecheck` reports an unused directive here if `t` ever accepts any string.
    // @ts-expect-error unknown message key
    const text = t("no.such.key");
    expect(text).toBe("no.such.key");
  });
});
