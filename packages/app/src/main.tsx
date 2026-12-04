import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles/app.css";
import "./styles/tokens.css";
import "./styles/global.css";
import { installTheme } from "./theme/theme.ts";

installTheme();

if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOK === "1")
  void import("./testHook.ts").then((hook) => hook.installTestHook());

// PROTOTYPE (prototype/circuit-list-shadcn): ?house=sample opens the sample house with extra devices.
void import("./prototypeWiring/boot.ts").then((b) => b.bootPrototypeHouse());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
