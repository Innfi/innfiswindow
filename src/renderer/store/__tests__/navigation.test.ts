import { describe, expect, test } from "vitest"

import {
  type ContextState,
  type DrawerTabInput,
  useAppStore,
} from "../app.store"

const store = useAppStore.getState

const logTab = (podName: string): DrawerTabInput => ({
  tabKey: `pod-log:${podName}`,
  type: "pod-log",
  namespace: "default",
  podName,
  containers: [],
})

describe("context switching", () => {
  test("a context visited for the first time starts empty", () => {
    store().setSelectedContext("a")
    store().setSelectedResourceType("Pods")
    store().setNameFilter("web")
    store().setLabelSelector("app=web")
    store().openDrawerTab(logTab("web-1"))

    store().setSelectedContext("b")

    const s = store()
    expect(s.selectedContext).toBe("b")
    expect(s.selectedResourceType).toBeNull()
    expect(s.nameFilter).toBe("")
    expect(s.labelSelector).toBe("")
    expect(s.drawerTabs).toEqual([])
    expect(s.activeTabId).toBeNull()
  })

  test("returning to a context restores what it was showing", () => {
    store().setSelectedContext("a")
    store().setSelectedResourceType("Deployments")
    store().setSelectedItem({ name: "web", namespace: "default" })
    store().setNameFilter("web")
    store().setLabelSelector("tier=front")

    store().setSelectedContext("b")
    store().setSelectedContext("a")

    const s = store()
    expect(s.selectedResourceType).toBe("Deployments")
    expect(s.selectedItem).toEqual({ name: "web", namespace: "default" })
    expect(s.nameFilter).toBe("web")
    expect(s.labelSelector).toBe("tier=front")
  })

  test("parks the outgoing context's state under its name", () => {
    store().setSelectedContext("a")
    store().setSelectedResourceType("Pods")
    store().setSelectedContext("b")

    expect(store().contextStates.a?.selectedResourceType).toBe("Pods")
  })

  test("each context keeps its own namespace", () => {
    store().setSelectedContext("a")
    store().setSelectedNamespace("team-a")
    store().setSelectedContext("b")
    expect(store().selectedNamespace).toBeNull()

    store().setSelectedNamespace("team-b")
    store().setSelectedContext("a")
    expect(store().selectedNamespace).toBe("team-a")
  })

  test("stream tabs come back marked restored, so they do not restart on their own", () => {
    store().setSelectedContext("a")
    store().openDrawerTab(logTab("web-1"))
    store().setSelectedContext("b")
    store().setSelectedContext("a")

    const [tab] = store().drawerTabs
    expect(tab.type).toBe("pod-log")
    expect(tab.type === "pod-log" && tab.restored).toBe(true)
    expect(store().activeTabId).toBe(tab.id)
  })

  test("a state saved by an older version, missing newer fields, still restores", () => {
    const old = {
      selectedResourceType: "Pods",
      customResourceTarget: null,
      selectedItem: null,
      selectedNamespace: null,
      nameFilter: "",
      drawerTabs: [],
      activeTabId: null,
    } as unknown as ContextState
    useAppStore.setState({ contextStates: { old } })

    store().setSelectedContext("old")

    const s = store()
    expect(s.selectedResourceType).toBe("Pods")
    expect(s.labelSelector).toBe("")
    expect(s.fieldSelector).toBe("")
    expect(s.accessReviewSubject).toBeNull()
  })

  test("a pending cross-reference jump does not follow into another context", () => {
    store().setSelectedContext("a")
    store().navigateToResourceRef("Pods", "web-1", "default")
    expect(store().pendingSelection).not.toBeNull()

    store().setSelectedContext("b")
    expect(store().pendingSelection).toBeNull()
  })
})

describe("view tabs", () => {
  test("a new tab copies the view without its selection or drawer", () => {
    store().setSelectedContext("a")
    store().setSelectedResourceType("Pods")
    store().setSelectedItem({ name: "web-1", namespace: "default" })
    store().openDrawerTab(logTab("web-1"))
    const first = store().activeViewTabId

    store().openViewTab()

    const s = store()
    expect(s.activeViewTabId).not.toBe(first)
    expect(s.viewTabs).toHaveLength(2)
    expect(s.selectedContext).toBe("a")
    expect(s.selectedResourceType).toBe("Pods")
    expect(s.selectedItem).toBeNull()
    expect(s.drawerTabs).toEqual([])
  })

  test("switching back restores the first tab's view and drawer", () => {
    store().setSelectedContext("a")
    store().setSelectedResourceType("Pods")
    store().openDrawerTab(logTab("web-1"))
    const first = store().activeViewTabId

    store().openViewTab({ context: "b", resourceType: "Nodes" })
    expect(store().selectedContext).toBe("b")
    expect(store().selectedResourceType).toBe("Nodes")

    store().setActiveViewTab(first)

    const s = store()
    expect(s.selectedContext).toBe("a")
    expect(s.selectedResourceType).toBe("Pods")
    expect(s.drawerTabs.map((t) => t.tabKey)).toEqual(["pod-log:web-1"])
  })

  test("closing the active tab activates its neighbour", () => {
    store().setSelectedContext("a")
    const first = store().activeViewTabId
    store().openViewTab({ context: "b", resourceType: "Nodes" })
    const second = store().activeViewTabId

    store().closeViewTab(second)

    const s = store()
    expect(s.viewTabs.map((v) => v.id)).toEqual([first])
    expect(s.activeViewTabId).toBe(first)
    expect(s.selectedContext).toBe("a")
  })

  test("the last tab cannot be closed", () => {
    const only = store().activeViewTabId
    store().closeViewTab(only)
    expect(store().viewTabs).toHaveLength(1)
  })
})

describe("drawer tabs", () => {
  test("opening the same tab key again activates the open tab", () => {
    store().openDrawerTab(logTab("web-1"))
    store().openDrawerTab(logTab("web-2"))
    store().openDrawerTab(logTab("web-1"))

    const s = store()
    expect(s.drawerTabs.map((t) => t.tabKey)).toEqual([
      "pod-log:web-1",
      "pod-log:web-2",
    ])
    expect(s.activeTabId).toBe("pod-log:web-1")
  })

  test("closing the active tab activates the one that took its place", () => {
    store().openDrawerTab(logTab("web-1"))
    store().openDrawerTab(logTab("web-2"))
    store().openDrawerTab(logTab("web-3"))
    store().setActiveDrawerTab("pod-log:web-2")

    store().closeDrawerTab("pod-log:web-2")

    expect(store().activeTabId).toBe("pod-log:web-3")
  })
})
