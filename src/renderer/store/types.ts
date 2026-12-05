// Shapes the store holds, shared by its slices and by the components that
// read them.
import type { AccessSubject } from "../../shared/k8s"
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

/** What `openDrawerTab` is given: a drawer tab before the store assigns its
 *  id, and before a context switch marks it restored. */
export type DrawerTabInput = DrawerTab extends infer T
  ? T extends DrawerTab
    ? Omit<T, "id" | "restored">
    : never
  : never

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
