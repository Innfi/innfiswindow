import { create } from "zustand"
import { persist } from "zustand/middleware"

import { changeOnlyStorage } from "./persist-storage"
import { type AlarmsSlice, createAlarmsSlice } from "./slices/alarms"
import { createErrorsSlice, type ErrorsSlice } from "./slices/errors"
import { createHistorySlice, type HistorySlice } from "./slices/history"
import {
  createNavigationSlice,
  type NavigationSlice,
} from "./slices/navigation"
import {
  createPreferencesSlice,
  type PreferencesSlice,
} from "./slices/preferences"

export * from "./types"

/** The whole store: one slice per concern, composed into a single
 *  `useAppStore` so components select across them as before. */
export type AppState = NavigationSlice &
  PreferencesSlice &
  HistorySlice &
  AlarmsSlice &
  ErrorsSlice

export const useAppStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createNavigationSlice(...a),
      ...createPreferencesSlice(...a),
      ...createHistorySlice(...a),
      ...createAlarmsSlice(...a),
      ...createErrorsSlice(...a),
    }),
    {
      name: "innfiswindow-app-store",
      storage: changeOnlyStorage(),
      partialize: (state) => ({
        themeId: state.themeId,
        refreshInterval: state.refreshInterval,
        collapsedSections: state.collapsedSections,
        sidebarCollapsed: state.sidebarCollapsed,
        alertMutes: state.alertMutes,
        contextStates: state.contextStates,
        contextNamespaces: state.contextNamespaces,
        contextAliases: state.contextAliases,
        writeHistory: state.writeHistory,
        alarmRules: state.alarmRules,
        alarmEntries: state.alarmEntries,
      }),
    },
  ),
)
