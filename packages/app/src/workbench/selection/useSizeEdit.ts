import type { Edit } from "@wirepath/engine";
import { useState } from "react";
import { useSession, sessionStore } from "../../session/store.ts";
import { reportClamps } from "../../tools/select/clampHint.ts";
import { toolStatus } from "../../tools/status.ts";

/**
 * Run a typed size (a face's length or direction, a Wall's thickness) as one undo step. Returns
 * the engine's reason for the last refusal (or a parse error the section sets), and says once in
 * the status bar when the edit pulled Openings or devices back onto a shortened face.
 */
export function useSizeEdit() {
  const applyEdit = useSession((s) => s.applyEdit);
  const [error, setError] = useState<string | null>(null);
  const run = (edit: Edit) => {
    const before = sessionStore.getState().plan;
    toolStatus.getState().setNotice(null);
    const refusal = applyEdit(edit);
    setError(refusal);
    if (refusal === null) reportClamps(before, sessionStore.getState().plan);
  };
  return { run, error, setError };
}
