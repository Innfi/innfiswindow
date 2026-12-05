import type { StateCreator } from "zustand"

import type { AppState } from "../app.store"
import type { ErrorEntry } from "../types"

/** Errors collected for the footer's error list. */
export interface ErrorsSlice {
  globalErrors: ErrorEntry[]
  unreadErrorCount: number
  addGlobalError: (message: string, source?: string) => void
  clearGlobalErrors: () => void
  resetUnreadErrorCount: () => void
}

export const createErrorsSlice: StateCreator<
  AppState,
  [["zustand/persist", unknown]],
  [],
  ErrorsSlice
> = (set, get) => ({
  globalErrors: [],
  unreadErrorCount: 0,
  addGlobalError: (message, source) => {
    const { globalErrors, unreadErrorCount } = get()
    const entry: ErrorEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      message,
      timestamp: new Date().toISOString(),
      source,
    }
    set({
      globalErrors: [...globalErrors, entry].slice(-100),
      unreadErrorCount: unreadErrorCount + 1,
    })
  },
  clearGlobalErrors: () => set({ globalErrors: [], unreadErrorCount: 0 }),
  resetUnreadErrorCount: () => set({ unreadErrorCount: 0 }),
})
