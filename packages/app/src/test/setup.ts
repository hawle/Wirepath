import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, vi } from "vitest";

// jsdom has no WebGL: the 3D panel's canvas is a placeholder in component tests. The mesh layer
// (`view3d/scene`) is tested on its own, without a canvas.
vi.mock("../view3d/Scene3D.tsx", () => ({
  Scene3D: () => createElement("div", { "data-testid": "scene-3d" }),
}));

// jsdom has no Web Animations API. Base UI's own switch makes popups unmount as soon as they close,
// without waiting for exit animations; the stub covers any call that still asks.
(globalThis as { BASE_UI_ANIMATIONS_DISABLED?: boolean }).BASE_UI_ANIMATIONS_DISABLED = true;
if (typeof Element.prototype.getAnimations !== "function") {
  Element.prototype.getAnimations = () => [];
}

// jsdom has no pointer capture; the bottom drawer (vaul) captures the pointer on a press.
if (typeof Element.prototype.setPointerCapture !== "function") {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

afterEach(cleanup);
