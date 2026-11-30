import { useStore } from "zustand";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { dragSnap } from "./jambSnap.ts";

/** The jamb snap of an Opening being slid or resized with Select: a mark where the jamb landed. */
export function DragSnapOverlay({ scale }: { scale: number }) {
  const snap = useStore(dragSnap, (s) => s.snap);
  return <SnapGuides snap={snap} scale={scale} />;
}
