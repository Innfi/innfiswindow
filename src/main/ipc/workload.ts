import { DebugContainerRequest } from "../handlers/types"
import {
  addEphemeralContainer,
  evictPod,
  getDaemonSet,
  getDeployment,
  getPod,
  getPodMetric,
  getPodMetrics,
  getReplicaSet,
  getStatefulSet,
  listDaemonSets,
  listDeploymentHistory,
  listDeployments,
  listPods,
  listReplicaSets,
  listStatefulSets,
  restartDaemonSet,
  restartDeployment,
  restartStatefulSet,
  rollbackDeployment,
  scaleDeployment,
  scaleReplicaSet,
  scaleStatefulSet,
  setDeploymentPaused,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerWorkloadHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  ipcMain.handle(
    "k8s:deployments:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listDeployments(
        getContextClients(args?.contextName).appsV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:replicasets:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listReplicaSets(
        getContextClients(args?.contextName).appsV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:pods:metrics",
    (_e, args?: { contextName?: string; namespace?: string }) =>
      getPodMetrics(
        getContextClients(args?.contextName).customObjects,
        args?.namespace,
      ),
  )
  ipcMain.handle(
    "k8s:pod:metrics",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getPodMetric(
        getContextClients(args.contextName).customObjects,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:pod:evict",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        options?: { gracePeriodSeconds?: number; dryRun?: boolean }
      },
    ) =>
      evictPod(
        getContextClients(args.contextName).coreV1,
        args.namespace,
        args.name,
        args.options,
      ),
  )
  ipcMain.handle(
    "k8s:pod:debug",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        request: DebugContainerRequest
      },
    ) =>
      addEphemeralContainer(
        getContextClients(args.contextName).coreV1,
        args.namespace,
        args.name,
        args.request,
      ),
  )
  ipcMain.handle(
    "k8s:pods:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
        fieldSelector?: string
      },
    ) => {
      const clients = getContextClients(args?.contextName)
      return listPods(
        clients.coreV1,
        args?.namespace,
        clients.appsV1,
        args?.labelSelector,
        args?.fieldSelector,
      )
    },
  )
  ipcMain.handle(
    "k8s:daemonsets:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listDaemonSets(
        getContextClients(args?.contextName).appsV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:statefulsets:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listStatefulSets(
        getContextClients(args?.contextName).appsV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )

  // The list handlers above return summaries; these fetch the one object whose
  // detail panel is open.
  ipcMain.handle(
    "k8s:deployment:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getDeployment(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:replicaset:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getReplicaSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:pod:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) => {
      const clients = getContextClients(args.contextName)
      return getPod(clients.coreV1, args.namespace, args.name, clients.appsV1)
    },
  )
  ipcMain.handle(
    "k8s:daemonset:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getDaemonSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:statefulset:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getStatefulSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )

  ipcMain.handle(
    "k8s:deployment:restart",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      restartDeployment(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:deployment:pause",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        paused: boolean
      },
    ) =>
      setDeploymentPaused(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
        args.paused,
      ),
  )
  ipcMain.handle(
    "k8s:deployment:scale",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        replicas: number
      },
    ) =>
      scaleDeployment(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
        args.replicas,
      ),
  )
  ipcMain.handle(
    "k8s:deployment:history",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        selector: Record<string, string>
      },
    ) =>
      listDeploymentHistory(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
        args.selector,
      ),
  )
  ipcMain.handle(
    "k8s:deployment:rollback",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        revision: number
      },
    ) =>
      rollbackDeployment(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
        args.revision,
      ),
  )

  ipcMain.handle(
    "k8s:statefulset:restart",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      restartStatefulSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )

  ipcMain.handle(
    "k8s:statefulset:scale",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        replicas: number
      },
    ) =>
      scaleStatefulSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
        args.replicas,
      ),
  )
  ipcMain.handle(
    "k8s:replicaset:scale",
    (
      _e,
      args: {
        contextName?: string
        namespace: string
        name: string
        replicas: number
      },
    ) =>
      scaleReplicaSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
        args.replicas,
      ),
  )

  ipcMain.handle(
    "k8s:daemonset:restart",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      restartDaemonSet(
        getContextClients(args.contextName).appsV1,
        args.namespace,
        args.name,
      ),
  )
}
import { TypedIpcMain } from "./typed-ipc"
