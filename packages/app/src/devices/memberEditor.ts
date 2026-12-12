import { createStore, useStore } from "zustand";
import { sessionStore } from "../session/store.ts";
import { selectedGroup } from "./groupSelection.ts";

/** A member of a selected Device group whose own editor the Inspector shows, and its group. */
export interface MemberEditing {
  readonly groupId: string;
  readonly deviceId: string;
}

interface MemberEditorState {
  /** Null while the Inspector shows the group itself. */
  readonly editing: MemberEditing | null;
  open(editing: MemberEditing): void;
  close(): void;
}

/**
 * The member of the selected Device group being edited on its own: the Inspector then shows that
 * device's editor (with a back button to the group) and the plan marks its icon. A member's Edit
 * button and a click on its icon in the group's expanded drawing open it; Back closes it, and so
 * does selecting another group, or no group (the selection stays the whole group meanwhile).
 */
export const memberEditor = createStore<MemberEditorState>()((set) => ({
  editing: null,
  open: (editing) => set({ editing }),
  close: () => set({ editing: null }),
}));

export const useMemberEditor = <T>(selector: (state: MemberEditorState) => T): T =>
  useStore(memberEditor, selector);

/** The member being edited while the selection is exactly its group; null otherwise. */
export function editedMember(
  editing: MemberEditing | null,
  group: { readonly id: string; readonly deviceIds: readonly string[] } | undefined,
): string | null {
  if (editing === null || group === undefined || editing.groupId !== group.id) return null;
  return group.deviceIds.includes(editing.deviceId) ? editing.deviceId : null;
}

// Another group selected, or none (or the member gone): the member's editor closes.
sessionStore.subscribe((state, prev) => {
  if (state.selection === prev.selection && state.plan === prev.plan) return;
  const { editing } = memberEditor.getState();
  if (editing === null) return;
  const group = state.plan === null ? undefined : selectedGroup(state.selection, state.plan);
  if (editedMember(editing, group) === null) memberEditor.getState().close();
});
