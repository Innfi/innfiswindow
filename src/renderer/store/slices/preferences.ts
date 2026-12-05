import type { StateCreator } from "zustand"

import type { AlertMutes } from "../../../shared/triage"
import type { AppState } from "../app.store"
import type { RefreshIntervalValue } from "../types"

/** Settings and display preferences: theme, refresh, sidebar, folded
 *  sections, muted alerts and context aliases. */
export interface PreferencesSlice {
  /** Detail-panel sections folded away, by the id `CollapsibleSection` is
   *  given. Absent means open, so a new section starts expanded. */
  collapsedSections: Record<string, boolean>
  /** "Needs attention" rows the reader dismissed or snoozed, per kubeconfig
   *  context (`""` for the default one) and then by alert id. */
  alertMutes: Record<string, AlertMutes>
  themeId: string
  refreshInterval: RefreshIntervalValue
  contextAliases: Record<string, string>
  /** Whether the Settings dialog is open. Not persisted. */
  settingsOpen: boolean
  /** Whether the left tree sidebar is folded to a narrow strip. */
  sidebarCollapsed: boolean
  toggleSidebarCollapsed: () => void
  setSettingsOpen: (open: boolean) => void
  toggleSectionCollapsed: (id: string) => void
  /** Replaces one context's mutes; an empty set removes the context's entry. */
  setAlertMutes: (context: string | null, mutes: AlertMutes) => void
  setThemeId: (id: string) => void
  setRefreshInterval: (interval: RefreshIntervalValue) => void
  setContextAlias: (contextName: string, alias: string) => void
}

export const createPreferencesSlice: StateCreator<
  AppState,
  [["zustand/persist", unknown]],
  [],
  PreferencesSlice
> = (set, get) => ({
  collapsedSections: {},
  alertMutes: {},
  themeId: "default",
  refreshInterval: 30,
  contextAliases: {},
  settingsOpen: false,
  sidebarCollapsed: false,
  toggleSidebarCollapsed: () =>
    set({ sidebarCollapsed: !get().sidebarCollapsed }),
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  toggleSectionCollapsed: (id) => {
    const { collapsedSections } = get()
    set({
      collapsedSections: {
        ...collapsedSections,
        [id]: !(collapsedSections[id] ?? false),
      },
    })
  },
  setAlertMutes: (context, mutes) => {
    const others = { ...get().alertMutes }
    delete others[context ?? ""]
    set({
      alertMutes:
        Object.keys(mutes).length > 0
          ? { ...others, [context ?? ""]: mutes }
          : others,
    })
  },
  setThemeId: (id) => set({ themeId: id }),
  setRefreshInterval: (interval) => set({ refreshInterval: interval }),
  setContextAlias: (contextName, alias) => {
    const { contextAliases } = get()
    if (alias.trim() === "") {
      const updated = { ...contextAliases }
      delete updated[contextName]
      set({ contextAliases: updated })
    } else {
      set({
        contextAliases: {
          ...contextAliases,
          [contextName]: alias.slice(0, 64),
        },
      })
    }
  },
})
