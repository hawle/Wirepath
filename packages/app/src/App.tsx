import { TooltipProvider } from "@/components/ui/tooltip";
import { StartScreen } from "./start/StartScreen.tsx";
import { useSession } from "./session/store.ts";
import { Workbench } from "./workbench/Workbench.tsx";

/** The start screen until a project is open, then the Workbench. */
export function App() {
  const open = useSession((s) => s.plan !== null);
  return <TooltipProvider>{open ? <Workbench /> : <StartScreen />}</TooltipProvider>;
}
