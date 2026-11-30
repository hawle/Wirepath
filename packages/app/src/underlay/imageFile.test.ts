import { createMemoryFolder, createProject } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { imageFileName, sniffImage, uniqueImageName } from "./imageFile.ts";

describe("sniffImage", () => {
  it("knows PNG, JPEG and WebP by their first bytes, whatever the file is called", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    const webp = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
    expect(sniffImage(new Uint8Array(webp))).toBe("image/webp");
  });

  it("refuses anything else", () => {
    expect(sniffImage(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // a PDF
    expect(sniffImage(new Uint8Array([]))).toBeNull();
    expect(
      sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])),
    ).toBeNull();
  });
});

describe("imageFileName", () => {
  it("keeps the name, turns path separators into underscores and never returns an empty name", () => {
    expect(imageFileName("ground.png", "image/png")).toBe("ground.png");
    expect(imageFileName("a/b\\c.jpg", "image/jpeg")).toBe("a_b_c.jpg");
    expect(imageFileName("  ", "image/webp")).toBe("floorplan.webp");
    expect(imageFileName("..", "image/png")).toBe("floorplan.png");
  });
});

describe("uniqueImageName", () => {
  it("reuses a name that is free or holds the same image, and numbers it when it holds another", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    const first = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]);
    const other = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 2]);

    expect(await uniqueImageName(project, "plan.png", first)).toBe("plan.png");
    await project.storeImage({ name: "plan.png", bytes: first });
    expect(await uniqueImageName(project, "plan.png", first)).toBe("plan.png");
    expect(await uniqueImageName(project, "plan.png", other)).toBe("plan-2.png");
    await project.storeImage({ name: "plan-2.png", bytes: other });
    expect(await uniqueImageName(project, "plan.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 3]))).toBe(
      "plan-3.png",
    );
  });
});
