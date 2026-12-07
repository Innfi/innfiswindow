import { describe, expect, test, vi } from "vitest"

import { changeOnlyStorage } from "../persist-storage"

interface Persisted {
  history: string[]
  theme: string
}

function setup(): {
  storage: NonNullable<ReturnType<typeof changeOnlyStorage<Persisted>>>
  setItem: ReturnType<typeof vi.spyOn>
} {
  const setItem = vi.spyOn(Storage.prototype, "setItem")
  const storage = changeOnlyStorage<Persisted>()
  if (!storage) throw new Error("no storage in jsdom")
  return { storage, setItem }
}

describe("changeOnlyStorage", () => {
  test("writes the first state it is given", () => {
    const { storage, setItem } = setup()
    storage.setItem("key", {
      state: { history: [], theme: "default" },
      version: 0,
    })
    expect(setItem).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem("key") ?? "")).toEqual({
      state: { history: [], theme: "default" },
      version: 0,
    })
  })

  test("skips a write whose fields are all the same references", () => {
    const { storage, setItem } = setup()
    const history = ["a"]
    storage.setItem("key", { state: { history, theme: "x" }, version: 0 })
    // `persist` hands over a new object every time; only the fields matter.
    storage.setItem("key", { state: { history, theme: "x" }, version: 0 })
    expect(setItem).toHaveBeenCalledTimes(1)
  })

  test("writes when any field is a new reference", () => {
    const { storage, setItem } = setup()
    const history = ["a"]
    storage.setItem("key", { state: { history, theme: "x" }, version: 0 })
    storage.setItem("key", {
      state: { history: [...history, "b"], theme: "x" },
      version: 0,
    })
    expect(setItem).toHaveBeenCalledTimes(2)
    expect(JSON.parse(localStorage.getItem("key") ?? "").state.history).toEqual(
      ["a", "b"],
    )
  })

  test("writes when the version changes", () => {
    const { storage, setItem } = setup()
    const state = { history: [], theme: "x" }
    storage.setItem("key", { state, version: 0 })
    storage.setItem("key", { state: { ...state }, version: 1 })
    expect(setItem).toHaveBeenCalledTimes(2)
  })

  test("writes again after the item was removed", () => {
    const { storage, setItem } = setup()
    const state = { history: [], theme: "x" }
    storage.setItem("key", { state, version: 0 })
    storage.removeItem("key")
    storage.setItem("key", { state: { ...state }, version: 0 })
    expect(setItem).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem("key")).not.toBeNull()
  })

  test("reads back what it wrote", () => {
    const { storage } = setup()
    storage.setItem("key", { state: { history: ["a"], theme: "x" } })
    expect(storage.getItem("key")).toEqual({
      state: { history: ["a"], theme: "x" },
    })
  })
})
