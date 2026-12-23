import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Direction } from "../layout/types.ts";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 2;

interface ViewState {
  direction: Direction;
  /** true면 교차 없는 보기 */
  hideCrossings: boolean;
  selectedId: string | null;
  setDirection(direction: Direction): void;
  setHideCrossings(hideCrossings: boolean): void;
  select(id: string | null): void;
}

export const useViewStore = create<ViewState>()(
  persist(
    (set) => ({
      direction: "vertical",
      hideCrossings: false,
      selectedId: null,
      setDirection: (direction) => set({ direction }),
      setHideCrossings: (hideCrossings) => set({ hideCrossings }),
      select: (selectedId) => set({ selectedId }),
    }),
    { name: "paper-graph-view", partialize: ({ direction, hideCrossings }) => ({ direction, hideCrossings }) },
  ),
);
