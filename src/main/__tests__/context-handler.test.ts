import { describe, expect, test, vi } from "vitest"

import type { ApiClients } from "../ipc/context-clients"
import { contextHandler, TypedIpcMain } from "../ipc/typed-ipc"

type Listener = (event: unknown, ...args: unknown[]) => unknown

/** Stands in for `ipcMain`: records each registered listener so a test can
 *  invoke it the way the renderer would. */
function fakeIpcMain(): {
  ipcMain: TypedIpcMain
  invoke: (channel: string, ...args: unknown[]) => unknown
} {
  const listeners = new Map<string, Listener>()
  const ipcMain = {
    handle: (channel: string, listener: Listener) =>
      listeners.set(channel, listener),
    on: () => undefined,
  } as unknown as TypedIpcMain
  return {
    ipcMain,
    invoke: (channel, ...args) => {
      const listener = listeners.get(channel)
      if (!listener) throw new Error(`nothing registered for ${channel}`)
      return listener({}, ...args)
    },
  }
}

/** Clients tagged with the context they were made for. */
const clientsFor = (contextName?: string | null): ApiClients =>
  ({ context: contextName ?? "default" }) as unknown as ApiClients

describe("contextHandler", () => {
  test("hands the handler the clients of the context it was asked about", async () => {
    const { ipcMain, invoke } = fakeIpcMain()
    const getContextClients = vi.fn(clientsFor)
    const handle = contextHandler(ipcMain, getContextClients)
    const run = vi.fn((clients: ApiClients) => [clients])
    handle("k8s:pods:list", run as never)

    const args = { contextName: "prod", namespace: "web" }
    await invoke("k8s:pods:list", args)

    expect(getContextClients).toHaveBeenCalledWith("prod")
    expect(run).toHaveBeenCalledWith({ context: "prod" }, args)
  })

  test("an absent argument means the default context", async () => {
    const { ipcMain, invoke } = fakeIpcMain()
    const getContextClients = vi.fn(clientsFor)
    const handle = contextHandler(ipcMain, getContextClients)
    const run = vi.fn(() => [])
    handle("k8s:pods:list", run as never)

    await invoke("k8s:pods:list")

    expect(getContextClients).toHaveBeenCalledWith(undefined)
    expect(run).toHaveBeenCalledWith({ context: "default" })
  })

  test("resolves the clients on every call, not once at registration", async () => {
    const { ipcMain, invoke } = fakeIpcMain()
    const getContextClients = vi.fn(clientsFor)
    const handle = contextHandler(ipcMain, getContextClients)
    handle("k8s:pods:list", (() => []) as never)
    expect(getContextClients).not.toHaveBeenCalled()

    await invoke("k8s:pods:list", { contextName: "a" })
    await invoke("k8s:pods:list", { contextName: "b" })

    // A retry after a 401 invalidates the context and calls again; it must get
    // the fresh clients, which only a per-call lookup gives.
    expect(getContextClients.mock.calls).toEqual([["a"], ["b"]])
  })

  test("returns what the handler returns, promise or not", async () => {
    const { ipcMain, invoke } = fakeIpcMain()
    const handle = contextHandler(ipcMain, clientsFor)
    handle("k8s:pods:list", (() => ["sync"]) as never)
    handle("k8s:nodes:list", (() => Promise.resolve(["async"])) as never)

    expect(await invoke("k8s:pods:list")).toEqual(["sync"])
    expect(await invoke("k8s:nodes:list")).toEqual(["async"])
  })
})
