import { describe, expect, test } from "vitest"

import { applyWatchEvents } from "../useK8sResource"

interface Row {
  name: string
  namespace: string
  v: number
}

const row = (name: string, v = 1, namespace = "default"): Row => ({
  name,
  namespace,
  v,
})

describe("applyWatchEvents", () => {
  test("replaces a changed row in place rather than moving it", () => {
    const prev = [row("a"), row("b"), row("c")]
    const next = applyWatchEvents(prev, [{ type: "update", item: row("b", 2) }])
    expect(next).toEqual([row("a"), row("b", 2), row("c")])
  })

  test("appends rows it has not seen, whatever the event type", () => {
    const prev = [row("a")]
    const next = applyWatchEvents(prev, [
      { type: "add", item: row("b") },
      // An update can arrive first when the add was coalesced away.
      { type: "update", item: row("c") },
    ])
    expect(next.map((r) => r.name)).toEqual(["a", "b", "c"])
  })

  test("drops deleted rows and ignores deletes of rows it never had", () => {
    const prev = [row("a"), row("b"), row("c")]
    const next = applyWatchEvents(prev, [
      { type: "delete", item: row("b") },
      { type: "delete", item: row("zzz") },
    ])
    expect(next.map((r) => r.name)).toEqual(["a", "c"])
  })

  test("applies a mixed batch in one pass", () => {
    const prev = [row("a"), row("b"), row("c")]
    const next = applyWatchEvents(prev, [
      { type: "delete", item: row("a") },
      { type: "update", item: row("c", 3) },
      { type: "add", item: row("d") },
    ])
    expect(next).toEqual([row("b"), row("c", 3), row("d")])
  })

  test("tells rows apart by namespace as well as name", () => {
    const prev = [row("a", 1, "one"), row("a", 1, "two")]
    const next = applyWatchEvents(prev, [
      { type: "update", item: row("a", 9, "two") },
    ])
    expect(next).toEqual([row("a", 1, "one"), row("a", 9, "two")])
  })

  test("leaves the previous array untouched", () => {
    const prev = [row("a"), row("b")]
    const snapshot = [...prev]
    applyWatchEvents(prev, [
      { type: "update", item: row("a", 2) },
      { type: "delete", item: row("b") },
    ])
    expect(prev).toEqual(snapshot)
  })

  test("keeps the objects of rows the batch did not touch", () => {
    const untouched = row("a")
    const next = applyWatchEvents(
      [untouched, row("b")],
      [{ type: "update", item: row("b", 2) }],
    )
    // The selected-row re-sync skips serializing when the row is the same
    // object, so this identity is what keeps watched lists cheap.
    expect(next[0]).toBe(untouched)
  })
})
