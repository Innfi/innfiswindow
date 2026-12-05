import type { StateCreator } from "zustand"

import { fieldSelectorFields } from "../../../shared/field-selector"
import type { AccessSubject } from "../../../shared/k8s"
import type { AlertMutes } from "../../../shared/triage"
import type { ResourceType } from "../../src/types/resource"
import type { AppState } from "../app.store"
import type {
  ContextState,
  CustomResourceTarget,
  DrawerTab,
  DrawerTabInput,
  PendingSelection,
  ViewSnapshot,
  ViewTab,
} from "../types"

/** The fields a context — and a view tab — owns, read off the live state.
 *  The one place that lists them: adding a field to `ContextState` fails to
 *  compile here until it is captured. */
function captureContextState(state: AppState): ContextState {
  return {
    selectedResourceType: state.selectedResourceType,
    customResourceTarget: state.customResourceTarget,
    accessReviewSubject: state.accessReviewSubject,
    selectedItem: state.selectedItem,
    selectedNamespace: state.selectedNamespace,
    nameFilter: state.nameFilter,
    labelSelector: state.labelSelector,
    fieldSelector: state.fieldSelector,
    drawerTabs: state.drawerTabs,
    activeTabId: state.activeTabId,
  }
}

/** A context visited for the first time. */
const EMPTY_CONTEXT_STATE: ContextState = {
  selectedResourceType: null,
  customResourceTarget: null,
  accessReviewSubject: null,
  selectedItem: null,
  selectedNamespace: null,
  nameFilter: "",
  labelSelector: "",
  fieldSelector: "",
  drawerTabs: [],
  activeTabId: null,
}

function captureView(state: AppState): ViewSnapshot {
  return {
    selectedContext: state.selectedContext,
    ...captureContextState(state),
  }
}

/** Live fields for a parked snapshot. A pending jump belongs to the view that
 *  was showing when it was made, so it never survives a tab switch. */
function restoreView(snapshot: ViewSnapshot): Partial<AppState> {
  return { ...snapshot, pendingSelection: null }
}

/** Ids of drawer tabs held by view tabs other than the active one. Their
 *  panels stay mounted (hidden) so streams survive a tab switch, which means a
 *  drawer tab id may live in only one view tab at a time. */
function parkedDrawerTabIds(viewTabs: ViewTab[]): Set<string> {
  return new Set(
    viewTabs.flatMap((v) => v.snapshot?.drawerTabs.map((t) => t.id) ?? []),
  )
}

let viewTabSeq = 1
const nextViewTabId = (): string => `view-${++viewTabSeq}`

/** What is on screen: context, resource type, selection, filters, the bottom
 *  drawer and view tabs, and each context's parked navigation state. */
export interface NavigationSlice {
  selectedResourceType: ResourceType | null
  customResourceTarget: CustomResourceTarget | null
  /** Who the access review view is pointed at, set by a click on a subject
   *  somewhere else. Null means the view keeps whatever it was showing. */
  accessReviewSubject: AccessSubject | null
  selectedItem: object | null
  /** Set by a cross-reference click, cleared by the view that resolves it. */
  pendingSelection: PendingSelection | null
  selectedNamespace: string | null
  selectedContext: string | null
  nameFilter: string
  /** The app bar's `-l` filter, in the canonical form `parseLabelSelector`
   *  produces. Sent to the API server with every list; `""` means unfiltered. */
  labelSelector: string
  /** The app bar's `--field-selector`, for the kinds that index anything to
   *  filter on. Unlike the label selector it is dropped when the view changes:
   *  the fields belong to the kind it was typed for. */
  fieldSelector: string
  drawerTabs: DrawerTab[]
  activeTabId: string | null
  /** Workspace tabs, each a full view: cluster, resource type, selection,
   *  filters and its own drawer (logs, shells, YAML). Not persisted. */
  viewTabs: ViewTab[]
  activeViewTabId: string
  contextStates: Record<string, ContextState>
  contextNamespaces: Record<string, string | null>
  setSelectedResourceType: (type: ResourceType | null) => void
  setCustomResourceTarget: (target: CustomResourceTarget | null) => void
  browseCustomResource: (target: CustomResourceTarget) => void
  inspectSubject: (subject: AccessSubject) => void
  setSelectedItem: (item: object | null) => void
  navigateToResource: (type: ResourceType, item: object) => void
  navigateToResourceRef: (
    type: ResourceType,
    name: string,
    namespace: string,
  ) => void
  clearPendingSelection: () => void
  setSelectedNamespace: (ns: string | null) => void
  setSelectedContext: (ctx: string | null) => void
  setNameFilter: (filter: string) => void
  setLabelSelector: (selector: string) => void
  setFieldSelector: (selector: string) => void
  openDrawerTab: (tab: DrawerTabInput) => void
  closeDrawerTab: (id: string) => void
  setActiveDrawerTab: (id: string) => void
  /** Opens a new view tab and switches to it. Without `init` it duplicates the
   *  current view (minus selection and drawer). */
  openViewTab: (init?: {
    context: string | null
    resourceType: ResourceType | null
  }) => void
  closeViewTab: (id: string) => void
  setActiveViewTab: (id: string) => void
  cleanupContextStates: (activeContextNames: string[]) => void
  markTabReconnected: (id: string) => void
}

export const createNavigationSlice: StateCreator<
  AppState,
  [["zustand/persist", unknown]],
  [],
  NavigationSlice
> = (set, get) => ({
  selectedResourceType: null,
  customResourceTarget: null,
  accessReviewSubject: null,
  selectedItem: null,
  pendingSelection: null,
  selectedNamespace: null,
  selectedContext: null,
  nameFilter: "",
  labelSelector: "",
  fieldSelector: "",
  drawerTabs: [],
  activeTabId: null,
  viewTabs: [{ id: "view-1", snapshot: null }],
  activeViewTabId: "view-1",
  contextStates: {},
  contextNamespaces: {},
  setSelectedResourceType: (type) =>
    set({
      selectedResourceType: type,
      selectedItem: null,
      // Picking a view by hand abandons any jump still waiting to resolve.
      pendingSelection: null,
      // A field selector is only meaningful against the kind it was typed
      // for — the next kind indexes different fields, and most index none
      // — so it does not follow the user across views the way the label
      // selector does.
      fieldSelector: fieldSelectorFields(type).length
        ? get().fieldSelector
        : "",
    }),
  setCustomResourceTarget: (target) =>
    set({
      customResourceTarget: target,
      selectedItem: null,
      pendingSelection: null,
    }),
  // Point the generic browser at a kind and show it, in one step: the
  // browser reads the target on mount, so setting it after the view
  // switched would render one frame of the previous kind.
  browseCustomResource: (target) =>
    set({
      customResourceTarget: target,
      selectedResourceType: "custom-resources",
      selectedItem: null,
      pendingSelection: null,
    }),
  // Same one-step switch for the access review view, which reads the
  // subject on mount.
  inspectSubject: (subject) =>
    set({
      accessReviewSubject: subject,
      selectedResourceType: "access-review",
      selectedItem: null,
      pendingSelection: null,
    }),
  setSelectedItem: (item) => set({ selectedItem: item }),
  navigateToResource: (type, item) =>
    set({ selectedResourceType: type, selectedItem: item }),
  // The cross-reference jump: the target is known by name only, so the
  // view is switched and the name parked for that view to resolve.
  navigateToResourceRef: (type, name, namespace) => {
    const { selectedContext, contextNamespaces, selectedNamespace } = get()
    const updates: Partial<AppState> = {
      selectedResourceType: type,
      selectedItem: null,
      pendingSelection: { type, name, namespace },
      // A filter carried over from the previous view would hide the very
      // row the jump is aimed at — the label selector as surely as the name,
      // since the target need not carry the labels that were being filtered
      // on.
      nameFilter: "",
      labelSelector: "",
      fieldSelector: "",
    }
    // So would a namespace scope that excludes the target. Move the scope
    // to the target's namespace rather than widening it to all of them,
    // which would re-list every object in the cluster.
    if (
      namespace &&
      selectedNamespace !== null &&
      selectedNamespace !== namespace
    ) {
      updates.selectedNamespace = namespace
      if (selectedContext !== null) {
        updates.contextNamespaces = {
          ...contextNamespaces,
          [selectedContext]: namespace,
        }
      }
    }
    set(updates)
  },
  clearPendingSelection: () => set({ pendingSelection: null }),
  setSelectedNamespace: (ns) => {
    const { selectedContext, contextNamespaces } = get()
    const updates: Partial<AppState> = { selectedNamespace: ns }
    if (selectedContext !== null) {
      updates.contextNamespaces = {
        ...contextNamespaces,
        [selectedContext]: ns,
      }
    }
    set(updates)
  },
  setSelectedContext: (ctx) => {
    const state = get()
    const prev = state.selectedContext

    // Save current context's navigation state
    const updatedContextStates = { ...state.contextStates }
    if (prev !== null) {
      updatedContextStates[prev] = captureContextState(state)
    }

    // Restore the new context's navigation state, field by field: a state
    // persisted by an older version can lack the newer fields.
    const saved = ctx !== null ? updatedContextStates[ctx] : undefined
    const { contextNamespaces } = state
    const restoredNamespace =
      ctx !== null && ctx in contextNamespaces ? contextNamespaces[ctx] : null
    if (saved) {
      // Mark stream tabs as restored so they don't auto-start. Skip any a
      // parked view tab already holds: it owns that panel now.
      const parked = parkedDrawerTabIds(state.viewTabs)
      const kept = saved.drawerTabs.filter((t) => !parked.has(t.id))
      const restoredTabs = kept.map((tab) => {
        if (tab.type === "pod-log" || tab.type === "pod-shell") {
          return { ...tab, restored: true }
        }
        return tab
      })
      set({
        selectedContext: ctx,
        contextStates: updatedContextStates,
        // A different cluster is a different set of objects; a jump aimed
        // at the old one must not land on a same-named row here.
        pendingSelection: null,
        selectedResourceType: saved.selectedResourceType,
        customResourceTarget: saved.customResourceTarget,
        accessReviewSubject: saved.accessReviewSubject ?? null,
        selectedItem: saved.selectedItem,
        selectedNamespace: restoredNamespace,
        nameFilter: saved.nameFilter,
        labelSelector: saved.labelSelector ?? "",
        fieldSelector: saved.fieldSelector ?? "",
        drawerTabs: restoredTabs,
        activeTabId: restoredTabs.some((t) => t.id === saved.activeTabId)
          ? saved.activeTabId
          : (restoredTabs[0]?.id ?? null),
      })
    } else {
      set({
        ...EMPTY_CONTEXT_STATE,
        selectedContext: ctx,
        contextStates: updatedContextStates,
        pendingSelection: null,
        selectedNamespace: restoredNamespace,
      })
    }
  },
  setNameFilter: (filter) => set({ nameFilter: filter }),
  setLabelSelector: (selector) => set({ labelSelector: selector }),
  setFieldSelector: (selector) => set({ fieldSelector: selector }),
  openDrawerTab: (tabData: DrawerTabInput) => {
    const { drawerTabs, viewTabs } = get()
    const existing = drawerTabs.find((t) => t.tabKey === tabData.tabKey)
    if (existing) {
      set({ activeTabId: existing.id })
      return
    }
    // Already open in another view tab: go there rather than start a
    // second panel on the same stream id.
    const owner = viewTabs.find((v) =>
      v.snapshot?.drawerTabs.some((t) => t.tabKey === tabData.tabKey),
    )
    const owned = owner?.snapshot?.drawerTabs.find(
      (t) => t.tabKey === tabData.tabKey,
    )
    if (owner && owned) {
      get().setActiveViewTab(owner.id)
      set({ activeTabId: owned.id })
      return
    }
    const id = tabData.tabKey
    const newTab: DrawerTab = { id, ...tabData } as DrawerTab
    set({ drawerTabs: [...drawerTabs, newTab], activeTabId: id })
  },
  closeDrawerTab: (id) => {
    const { drawerTabs, activeTabId } = get()
    const remaining = drawerTabs.filter((t) => t.id !== id)
    let nextActive = activeTabId
    if (activeTabId === id) {
      const idx = drawerTabs.findIndex((t) => t.id === id)
      nextActive = remaining[idx]?.id ?? remaining[idx - 1]?.id ?? null
    }
    set({ drawerTabs: remaining, activeTabId: nextActive })
  },
  setActiveDrawerTab: (id) => set({ activeTabId: id }),
  openViewTab: (init) => {
    const state = get()
    const id = nextViewTabId()
    const context = init ? init.context : state.selectedContext
    let namespace: string | null = null
    if (context === state.selectedContext) {
      namespace = state.selectedNamespace
    } else if (context !== null) {
      namespace = state.contextNamespaces[context] ?? null
    }
    const fresh: ViewSnapshot = {
      selectedContext: context,
      selectedResourceType: init
        ? init.resourceType
        : state.selectedResourceType,
      customResourceTarget: init ? null : state.customResourceTarget,
      accessReviewSubject: init ? null : state.accessReviewSubject,
      selectedItem: null,
      selectedNamespace: namespace,
      nameFilter: "",
      labelSelector: init ? "" : state.labelSelector,
      fieldSelector: "",
      drawerTabs: [],
      activeTabId: null,
    }
    const viewTabs = state.viewTabs.map((v) =>
      v.id === state.activeViewTabId
        ? { ...v, snapshot: captureView(state) }
        : v,
    )
    const idx = viewTabs.findIndex((v) => v.id === state.activeViewTabId)
    viewTabs.splice(idx + 1, 0, { id, snapshot: null })
    set({ ...restoreView(fresh), viewTabs, activeViewTabId: id })
  },
  setActiveViewTab: (id) => {
    const state = get()
    if (id === state.activeViewTabId) return
    const target = state.viewTabs.find((v) => v.id === id)
    if (!target?.snapshot) return
    const current = captureView(state)
    set({
      ...restoreView(target.snapshot),
      viewTabs: state.viewTabs.map((v) => {
        if (v.id === id) return { ...v, snapshot: null }
        if (v.id === state.activeViewTabId) return { ...v, snapshot: current }
        return v
      }),
      activeViewTabId: id,
    })
  },
  closeViewTab: (id) => {
    const state = get()
    if (state.viewTabs.length <= 1) return
    const idx = state.viewTabs.findIndex((v) => v.id === id)
    if (idx < 0) return
    const remaining = state.viewTabs.filter((v) => v.id !== id)
    if (id !== state.activeViewTabId) {
      set({ viewTabs: remaining })
      return
    }
    const next = remaining[idx] ?? remaining[idx - 1]
    if (!next.snapshot) return
    set({
      ...restoreView(next.snapshot),
      viewTabs: remaining.map((v) =>
        v.id === next.id ? { ...v, snapshot: null } : v,
      ),
      activeViewTabId: next.id,
    })
  },
  cleanupContextStates: (activeContextNames) => {
    const { contextStates, contextNamespaces, contextAliases, alertMutes } =
      get()
    const cleaned: Record<string, ContextState> = {}
    const cleanedNs: Record<string, string | null> = {}
    const cleanedAliases: Record<string, string> = {}
    // "" is the default context, which has no name to go stale.
    const cleanedMutes: Record<string, AlertMutes> = {}
    if (alertMutes[""]) cleanedMutes[""] = alertMutes[""]
    for (const name of activeContextNames) {
      if (alertMutes[name]) cleanedMutes[name] = alertMutes[name]
      if (contextStates[name]) cleaned[name] = contextStates[name]
      if (name in contextNamespaces) cleanedNs[name] = contextNamespaces[name]
      if (name in contextAliases) cleanedAliases[name] = contextAliases[name]
    }
    set({
      contextStates: cleaned,
      contextNamespaces: cleanedNs,
      contextAliases: cleanedAliases,
      alertMutes: cleanedMutes,
    })
  },
  markTabReconnected: (id) => {
    const { drawerTabs } = get()
    set({
      drawerTabs: drawerTabs.map((tab) =>
        tab.id === id && (tab.type === "pod-log" || tab.type === "pod-shell")
          ? { ...tab, restored: false }
          : tab,
      ),
    })
  },
})
