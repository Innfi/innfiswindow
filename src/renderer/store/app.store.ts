import { create } from "zustand"
import {
  createJSONStorage,
  persist,
  type PersistStorage,
} from "zustand/middleware"

import { fieldSelectorFields } from "../../shared/field-selector"
import type { AccessSubject } from "../../shared/k8s"
import type { AlertMutes } from "../../shared/triage"
import type { ResourceGvk, ResourceKind } from "../lib/resource-gvk"
import type { ResourceType } from "../src/types/resource"

interface K8sPodContainer {
  name: string
  image: string
  restartCount: number
}

export interface AlarmRule {
  id: string
  name: string
  severity: "critical" | "warning" | "info"
  conditionType:
    | "pod-not-running"
    | "deployment-unavailable"
    | "warning-event"
    | "node-not-ready"
  context: string
  namespace?: string
  resourceNameFilter?: string
}

export interface AlarmEntry {
  id: string
  ruleId: string
  ruleName: string
  severity: "critical" | "warning" | "info"
  context: string
  sourceKind: string
  sourceName: string
  namespace: string | null
  message: string
  triggeredAt: string
}

export interface ErrorEntry {
  id: string
  message: string
  timestamp: string
  source?: string
}

export interface HistoryEntry {
  id: string
  timestamp: string
  action:
    | "create"
    | "update"
    | "delete"
    | "evict"
    | "expand"
    | "apply"
    | "restart"
    | "scale"
    | "suspend"
    | "resume"
    | "pause"
    | "cordon"
    | "uncordon"
    | "drain"
    | "label"
    | "taint"
    | "debug"
    | "copy"
  resourceKind: string
  resourceName: string
  namespace: string | null
  context: string
  success: boolean
  error?: string
  yamlSnapshot?: string
}

export type DrawerTab =
  | {
      id: string
      tabKey: string
      type: "pod-log"
      namespace: string
      podName: string
      containers: K8sPodContainer[]
      /** The context the log was opened against, so a read started before a
       *  context switch keeps streaming from the same cluster. */
      contextName?: string
      restored?: boolean
    }
  | {
      id: string
      tabKey: string
      type: "new-resource"
      resourceKind: string
    }
  | {
      id: string
      tabKey: string
      type: "pod-shell"
      sessionId: string
      namespace: string
      podName: string
      containerName: string
      /** The context the session was opened against, so a reconnect after a
       *  context switch still lands on the same cluster. */
      contextName?: string
      restored?: boolean
    }
  | {
      id: string
      tabKey: string
      type: "yaml-edit"
      resourceKind: ResourceKind
      /** Required for a kind outside the built-in GVK table — a custom
       *  resource, whose group/version only its CRD knows. */
      gvk?: ResourceGvk
      resourceName: string
      namespace: string
      initialYaml: string
      /** The context the object was opened from, so a save after a context
       *  switch still lands on the same cluster. */
      contextName?: string
    }
  | {
      id: string
      tabKey: string
      type: "custom-stream"
      socketPath: string
      label: string
    }
  | {
      id: string
      tabKey: string
      type: "port-forward"
      resourceKind: "Pod" | "Service"
      resourceName: string
      namespace: string
      localPort: number
      targetPort: number
      /** The context the target was opened from, so the forward keeps going to
       *  the same cluster after a context switch. */
      contextName?: string
    }

export type DrawerTabInput =
  | {
      tabKey: string
      type: "pod-log"
      namespace: string
      podName: string
      containers: K8sPodContainer[]
      contextName?: string
    }
  | { tabKey: string; type: "new-resource"; resourceKind: string }
  | {
      tabKey: string
      type: "pod-shell"
      sessionId: string
      namespace: string
      podName: string
      containerName: string
      contextName?: string
    }
  | {
      tabKey: string
      type: "yaml-edit"
      resourceKind: ResourceKind
      /** Required for a kind outside the built-in GVK table — a custom
       *  resource, whose group/version only its CRD knows. */
      gvk?: ResourceGvk
      resourceName: string
      namespace: string
      initialYaml: string
      /** The context the object was opened from, so a save after a context
       *  switch still lands on the same cluster. */
      contextName?: string
    }
  | {
      tabKey: string
      type: "custom-stream"
      socketPath: string
      label: string
    }
  | {
      tabKey: string
      type: "port-forward"
      resourceKind: "Pod" | "Service"
      resourceName: string
      namespace: string
      localPort: number
      targetPort: number
      /** The context the target was opened from, so the forward keeps going to
       *  the same cluster after a context switch. */
      contextName?: string
    }

export type RefreshIntervalValue = 10 | 30 | 60 | 120 | "off"

/** Which CRD version the generic custom-resource browser is pointed at. Held
 *  as a CRD name rather than a resolved ref so the printer columns are always
 *  re-read from the live CRD, which an operator upgrade can change. */
export interface CustomResourceTarget {
  crdName: string
  version: string
}

/**
 * A jump to another object aimed by name, before the target list has been
 * fetched. `selectedItem` has to be a real row — the detail panel's
 * `detailGuard` and its poll-tick re-sync both key off the list's own shape —
 * so a cross-reference click parks its target here and the view for `type`
 * resolves it against the rows it loads.
 */
export interface PendingSelection {
  type: ResourceType
  name: string
  /** `""` for a cluster-scoped kind. */
  namespace: string
}

export interface ContextState {
  selectedResourceType: ResourceType | null
  customResourceTarget: CustomResourceTarget | null
  accessReviewSubject: AccessSubject | null
  selectedItem: object | null
  selectedNamespace: string | null
  nameFilter: string
  labelSelector: string
  fieldSelector: string
  drawerTabs: DrawerTab[]
  activeTabId: string | null
}

/** Everything a view tab owns: the live top-level fields while it is active,
 *  parked here while another tab is. */
export interface ViewSnapshot extends ContextState {
  selectedContext: string | null
}

export interface ViewTab {
  id: string
  /** Null for the active tab, whose state is the live top-level fields. */
  snapshot: ViewSnapshot | null
}

function captureView(state: AppState): ViewSnapshot {
  return {
    selectedContext: state.selectedContext,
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

/**
 * localStorage that skips a write when every persisted field is the same
 * reference the last write saw. `persist` writes on every `set()`, persisted
 * field or not, and the persisted slice carries up to 500 history entries with
 * their YAML and 1000 alarm entries — so without this, a row click or a poll
 * re-syncing the selected item paid for a synchronous stringify and a
 * localStorage write. Every action replaces a field it changes, so reference
 * equality is enough to know nothing persisted changed.
 */
function changeOnlyStorage<S>(): PersistStorage<S> | undefined {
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

let viewTabSeq = 1
const nextViewTabId = (): string => `view-${++viewTabSeq}`

interface AppState {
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
  /** Detail-panel sections folded away, by the id `CollapsibleSection` is
   *  given. Absent means open, so a new section starts expanded. */
  collapsedSections: Record<string, boolean>
  /** "Needs attention" rows the reader dismissed or snoozed, per kubeconfig
   *  context (`""` for the default one) and then by alert id. */
  alertMutes: Record<string, AlertMutes>
  themeId: string
  refreshInterval: RefreshIntervalValue
  drawerTabs: DrawerTab[]
  activeTabId: string | null
  /** Workspace tabs, each a full view: cluster, resource type, selection,
   *  filters and its own drawer (logs, shells, YAML). Not persisted. */
  viewTabs: ViewTab[]
  activeViewTabId: string
  contextStates: Record<string, ContextState>
  contextNamespaces: Record<string, string | null>
  contextAliases: Record<string, string>
  writeHistory: HistoryEntry[]
  alarmRules: AlarmRule[]
  alarmEntries: AlarmEntry[]
  globalErrors: ErrorEntry[]
  unreadErrorCount: number
  /** Whether the Settings dialog is open. Not persisted. */
  settingsOpen: boolean
  /** Whether the left tree sidebar is folded to a narrow strip. */
  sidebarCollapsed: boolean
  toggleSidebarCollapsed: () => void
  setSettingsOpen: (open: boolean) => void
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
  toggleSectionCollapsed: (id: string) => void
  /** Replaces one context's mutes; an empty set removes the context's entry. */
  setAlertMutes: (context: string | null, mutes: AlertMutes) => void
  setThemeId: (id: string) => void
  setRefreshInterval: (interval: RefreshIntervalValue) => void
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
  setContextAlias: (contextName: string, alias: string) => void
  appendHistory: (entry: Omit<HistoryEntry, "id" | "timestamp">) => void
  clearHistory: () => void
  addAlarmRule: (rule: Omit<AlarmRule, "id">) => void
  deleteAlarmRule: (id: string) => void
  appendAlarmEntries: (entries: AlarmEntry[]) => void
  clearAlarmEntries: () => void
  addGlobalError: (message: string, source?: string) => void
  clearGlobalErrors: () => void
  resetUnreadErrorCount: () => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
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
      collapsedSections: {},
      alertMutes: {},
      themeId: "default",
      refreshInterval: 30,
      drawerTabs: [],
      activeTabId: null,
      viewTabs: [{ id: "view-1", snapshot: null }],
      activeViewTabId: "view-1",
      contextStates: {},
      contextNamespaces: {},
      contextAliases: {},
      writeHistory: [],
      alarmRules: [],
      alarmEntries: [],
      globalErrors: [],
      unreadErrorCount: 0,
      settingsOpen: false,
      sidebarCollapsed: false,
      toggleSidebarCollapsed: () =>
        set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setSettingsOpen: (open) => set({ settingsOpen: open }),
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
          updatedContextStates[prev] = {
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

        // Restore new context's navigation state or use defaults
        const saved = ctx !== null ? updatedContextStates[ctx] : undefined
        const { contextNamespaces } = state
        const restoredNamespace =
          ctx !== null && ctx in contextNamespaces
            ? contextNamespaces[ctx]
            : null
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
            selectedContext: ctx,
            contextStates: updatedContextStates,
            pendingSelection: null,
            selectedResourceType: null,
            customResourceTarget: null,
            accessReviewSubject: null,
            selectedItem: null,
            selectedNamespace: restoredNamespace,
            nameFilter: "",
            labelSelector: "",
            fieldSelector: "",
            drawerTabs: [],
            activeTabId: null,
          })
        }
      },
      setNameFilter: (filter) => set({ nameFilter: filter }),
      setLabelSelector: (selector) => set({ labelSelector: selector }),
      setFieldSelector: (selector) => set({ fieldSelector: selector }),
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
            if (v.id === state.activeViewTabId)
              return { ...v, snapshot: current }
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
          if (name in contextNamespaces)
            cleanedNs[name] = contextNamespaces[name]
          if (name in contextAliases)
            cleanedAliases[name] = contextAliases[name]
        }
        set({
          contextStates: cleaned,
          contextNamespaces: cleanedNs,
          contextAliases: cleanedAliases,
          alertMutes: cleanedMutes,
        })
      },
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
      appendHistory: (entry) => {
        const { writeHistory } = get()
        const newEntry: HistoryEntry = {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          timestamp: new Date().toISOString(),
        }
        set({ writeHistory: [...writeHistory, newEntry].slice(-500) })
      },
      clearHistory: () => set({ writeHistory: [] }),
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
      addGlobalError: (message, source) => {
        const { globalErrors, unreadErrorCount } = get()
        const entry: ErrorEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          message,
          timestamp: new Date().toISOString(),
          source,
        }
        set({
          globalErrors: [...globalErrors, entry].slice(-100),
          unreadErrorCount: unreadErrorCount + 1,
        })
      },
      clearGlobalErrors: () => set({ globalErrors: [], unreadErrorCount: 0 }),
      resetUnreadErrorCount: () => set({ unreadErrorCount: 0 }),
      markTabReconnected: (id) => {
        const { drawerTabs } = get()
        set({
          drawerTabs: drawerTabs.map((tab) =>
            tab.id === id &&
            (tab.type === "pod-log" || tab.type === "pod-shell")
              ? { ...tab, restored: false }
              : tab,
          ),
        })
      },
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
