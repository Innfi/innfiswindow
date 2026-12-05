import type { StateCreator } from "zustand"

import type { AppState } from "../app.store"
import type { AlarmEntry, AlarmRule } from "../types"

/** Alarm rules and the entries their evaluations produced. */
export interface AlarmsSlice {
  alarmRules: AlarmRule[]
  alarmEntries: AlarmEntry[]
  addAlarmRule: (rule: Omit<AlarmRule, "id">) => void
  deleteAlarmRule: (id: string) => void
  appendAlarmEntries: (entries: AlarmEntry[]) => void
  clearAlarmEntries: () => void
}

export const createAlarmsSlice: StateCreator<
  AppState,
  [["zustand/persist", unknown]],
  [],
  AlarmsSlice
> = (set, get) => ({
  alarmRules: [],
  alarmEntries: [],
  addAlarmRule: (rule) => {
    const { alarmRules } = get()
    const newRule: AlarmRule = {
      ...rule,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    }
    set({ alarmRules: [...alarmRules, newRule] })
  },
  deleteAlarmRule: (id) => {
    const { alarmRules } = get()
    set({ alarmRules: alarmRules.filter((r) => r.id !== id) })
  },
  appendAlarmEntries: (entries) => {
    const { alarmEntries } = get()
    const nowMinute = new Date().toISOString().slice(0, 16)
    const dedupedNew = entries.filter((newEntry) => {
      const duplicate = alarmEntries.find(
        (e) =>
          e.ruleId === newEntry.ruleId &&
          e.sourceName === newEntry.sourceName &&
          e.namespace === newEntry.namespace &&
          e.triggeredAt.slice(0, 16) === nowMinute,
      )
      return !duplicate
    })
    set({
      alarmEntries: [...alarmEntries, ...dedupedNew].slice(-1000),
    })
  },
  clearAlarmEntries: () => set({ alarmEntries: [] }),
})
