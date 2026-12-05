import { createJSONStorage, type PersistStorage } from "zustand/middleware"

/**
 * localStorage that skips a write when every persisted field is the same
 * reference the last write saw. `persist` writes on every `set()`, persisted
 * field or not, and the persisted slice carries up to 500 history entries with
 * their YAML and 1000 alarm entries — so without this, a row click or a poll
 * re-syncing the selected item paid for a synchronous stringify and a
 * localStorage write. Every action replaces a field it changes, so reference
 * equality is enough to know nothing persisted changed.
 */
export function changeOnlyStorage<S>(): PersistStorage<S> | undefined {
  const base = createJSONStorage<S>(() => localStorage)
  if (!base) return undefined
  let last: { state: Record<string, unknown>; version?: number } | null = null
  return {
    getItem: (name) => base.getItem(name),
    setItem: (name, value) => {
      const state = value.state as Record<string, unknown>
      if (
        last !== null &&
        last.version === value.version &&
        Object.keys(state).every((k) => state[k] === last?.state[k])
      ) {
        return
      }
      last = { state, version: value.version }
      return base.setItem(name, value)
    },
    removeItem: (name) => {
      last = null
      return base.removeItem(name)
    },
  }
}
