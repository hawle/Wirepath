import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, vi } from "vitest";

// jsdom has no WebGL: the 3D panel's canvas is a placeholder in component tests. The mesh layer
// (`view3d/scene`) is tested on its own, without a canvas.
vi.mock("../view3d/Scene3D.tsx", () => ({
  Scene3D: () => createElement("div", { "data-testid": "scene-3d" }),
}));

afterEach(cleanup);
