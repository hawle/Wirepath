import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles/tokens.css";
import "./styles/global.css";

if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOK === "1")
  void import("./testHook.ts").then((hook) => hook.installTestHook());

void import("./prototypeWiring/boot.ts").then((b) => b.bootPrototypeHouse());

import { applyTheme } from "./prototypeWiring/ThemeSwitcher.tsx";
applyTheme();
import { applyLook } from "./prototypeWiring/LookSwitcher.tsx";
applyLook();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
