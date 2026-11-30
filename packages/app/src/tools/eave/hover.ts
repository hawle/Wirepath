import { createStore } from "zustand";

/** The Wall face under the pointer, shown highlighted so the click is not a surprise. */
export const eaveHover = createStore<{ readonly faceId: string | null }>()(() => ({ faceId: null }));
