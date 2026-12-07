import type { WebContents } from "electron"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { KubeConfig, V1ConfigMap } from "@kubernetes/client-node"

import type { WatchEventMessage } from "../../shared/watch"
import type { ApiClients } from "../ipc/context-clients"

// The informer is replaced by a hand-driven fake, so these run without a
// cluster: a test fires ADD / UPDATE / DELETE itself and reads what the
// registry sent on.
type Handler = (obj: unknown) => void

interface FakeInformer {
  handlers: Map<string, Handler[]>
  items: V1ConfigMap[]
  fire: (event: string, obj: V1ConfigMap) => void
}

const informers: FakeInformer[] = []

vi.mock("@kubernetes/client-node", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@kubernetes/client-node")>()
  return {
    ...actual,
    makeInformer: () => {
      const handlers = new Map<string, Handler[]>()
      const fake: FakeInformer = {
        handlers,
        items: [],
        fire: (event, obj) => handlers.get(event)?.forEach((h) => h(obj)),
      }
      informers.push(fake)
      return {
        on: (event: string, handler: Handler) => {
          handlers.set(event, [...(handlers.get(event) ?? []), handler])
        },
        off: () => {},
        start: () => Promise.resolve(),
        stop: () => Promise.resolve(),
        list: () => fake.items,
        get: () => undefined,
      }
    },
  }
})

const { startWatch, stopAllWatches, WATCH_BATCH_MS, WATCH_EVENT_CHANNEL } =
  await import("../informers")

const deps = {
  getKubeConfig: () => ({}) as KubeConfig,
  getContextClients: () => ({}) as ApiClients,
}

const cm = (name: string, keys: string[] = []): V1ConfigMap => ({
  metadata: { name, namespace: "default" },
  data: Object.fromEntries(keys.map((k) => [k, "v"])),
})

function fakeSender(): { sender: WebContents; messages: WatchEventMessage[] } {
  const messages: WatchEventMessage[] = []
  const sender = {
    send: (channel: string, message: WatchEventMessage) => {
      if (channel === WATCH_EVENT_CHANNEL) messages.push(message)
    },
    isDestroyed: () => false,
    on: () => {},
  }
  return { sender: sender as unknown as WebContents, messages }
}

async function watchConfigMaps(): Promise<{
  informer: FakeInformer
  messages: WatchEventMessage[]
  subId: string
}> {
  const { sender, messages } = fakeSender()
  const { subId } = await startWatch(
    deps,
    { resource: "configmaps", contextName: `ctx-${informers.length}` },
    sender,
  )
  return { informer: informers[informers.length - 1], messages, subId }
}

describe("informer event batching", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    stopAllWatches()
    vi.useRealTimers()
  })

  test("events within one window go out as one message", async () => {
    const { informer, messages, subId } = await watchConfigMaps()

    informer.fire("add", cm("a"))
    informer.fire("add", cm("b"))
    informer.fire("add", cm("c"))
    expect(messages).toEqual([])

    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)
    expect(messages).toHaveLength(1)
    expect(messages[0].subId).toBe(subId)
    expect(messages[0].events.map((e) => e.type)).toEqual(["add", "add", "add"])
  })

  test("sends only each object's latest state", async () => {
    const { informer, messages } = await watchConfigMaps()

    informer.fire("add", cm("a"))
    informer.fire("update", cm("a", ["one"]))
    informer.fire("update", cm("a", ["one", "two"]))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)

    const [{ events }] = messages
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: "update",
      item: { name: "a", keys: ["one", "two"] },
    })
  })

  test("an update that leaves the row unchanged is not sent", async () => {
    const { informer, messages } = await watchConfigMaps()

    informer.fire("add", cm("a", ["k"]))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)
    expect(messages).toHaveLength(1)

    // Same summary — a resourceVersion bump, say. Nothing to send.
    informer.fire("update", cm("a", ["k"]))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS * 5)
    expect(messages).toHaveLength(1)

    informer.fire("update", cm("a", ["k", "k2"]))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)
    expect(messages).toHaveLength(2)
  })

  test("an object deleted and re-created with the same summary is sent again", async () => {
    const { informer, messages } = await watchConfigMaps()

    informer.fire("add", cm("a"))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)
    informer.fire("delete", cm("a"))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)
    informer.fire("add", cm("a"))
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS)

    expect(messages.map((m) => m.events[0].type)).toEqual([
      "add",
      "delete",
      "add",
    ])
  })

  test("a quiet watch sends nothing", async () => {
    const { messages } = await watchConfigMaps()
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS * 10)
    expect(messages).toEqual([])
  })

  test("nothing queued is sent after the watch is stopped", async () => {
    const { informer, messages } = await watchConfigMaps()

    informer.fire("add", cm("a"))
    stopAllWatches()
    await vi.advanceTimersByTimeAsync(WATCH_BATCH_MS * 2)

    expect(messages).toEqual([])
  })
})
