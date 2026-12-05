import type { StateCreator } from "zustand"

import type { AppState } from "../app.store"
import type { HistoryEntry } from "../types"

/** The write log the History view shows. Components record through
 *  `useRecordHistory`, never `appendHistory` directly. */
export interface HistorySlice {
  writeHistory: HistoryEntry[]
  appendHistory: (entry: Omit<HistoryEntry, "id" | "timestamp">) => void
  clearHistory: () => void
}

export const createHistorySlice: StateCreator<
  AppState,
  [["zustand/persist", unknown]],
  [],
  HistorySlice
> = (set, get) => ({
  writeHistory: [],
  appendHistory: (entry) => {
    const { writeHistory } = get()
    const newEntry: HistoryEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      timestamp: new Date().toISOString(),
    }
    set({ writeHistory: [...writeHistory, newEntry].slice(-500) })
  },
  clearHistory: () => set({ writeHistory: [] }),
})
