import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles/app.css";
import "./styles/tokens.css";
import "./styles/global.css";
import { installTheme } from "./theme/theme.ts";
import { startRouting } from "./routing/start.ts";

installTheme();
startRouting();

if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOK === "1")
  void import("./testHook.ts").then((hook) => hook.installTestHook());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
