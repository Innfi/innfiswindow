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
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:deployments:list", (c, args) =>
    listDeployments(c.appsV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:replicasets:list", (c, args) =>
    listReplicaSets(c.appsV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:pods:metrics", (c, args) =>
    getPodMetrics(c.customObjects, args?.namespace),
  )
  handle("k8s:pod:metrics", (c, args) =>
    getPodMetric(c.customObjects, args.namespace, args.name),
  )
  handle("k8s:pod:evict", (c, args) =>
    evictPod(c.coreV1, args.namespace, args.name, args.options),
  )
  handle("k8s:pod:debug", (c, args) =>
    addEphemeralContainer(c.coreV1, args.namespace, args.name, args.request),
  )
  handle("k8s:pods:list", (c, args) => {
    return listPods(
      c.coreV1,
      args?.namespace,
      c.appsV1,
      args?.labelSelector,
      args?.fieldSelector,
    )
  })
  handle("k8s:daemonsets:list", (c, args) =>
    listDaemonSets(c.appsV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:statefulsets:list", (c, args) =>
    listStatefulSets(c.appsV1, args?.namespace, args?.labelSelector),
  )

  // The list handlers above return summaries; these fetch the one object whose
  // detail panel is open.
  handle("k8s:deployment:get", (c, args) =>
    getDeployment(c.appsV1, args.namespace, args.name),
  )
  handle("k8s:replicaset:get", (c, args) =>
    getReplicaSet(c.appsV1, args.namespace, args.name),
  )
  handle("k8s:pod:get", (c, args) => {
    return getPod(c.coreV1, args.namespace, args.name, c.appsV1)
  })
  handle("k8s:daemonset:get", (c, args) =>
    getDaemonSet(c.appsV1, args.namespace, args.name),
  )
  handle("k8s:statefulset:get", (c, args) =>
    getStatefulSet(c.appsV1, args.namespace, args.name),
  )

  handle("k8s:deployment:restart", (c, args) =>
    restartDeployment(c.appsV1, args.namespace, args.name),
  )
  handle("k8s:deployment:pause", (c, args) =>
    setDeploymentPaused(c.appsV1, args.namespace, args.name, args.paused),
  )
  handle("k8s:deployment:scale", (c, args) =>
    scaleDeployment(c.appsV1, args.namespace, args.name, args.replicas),
  )
  handle("k8s:deployment:history", (c, args) =>
    listDeploymentHistory(c.appsV1, args.namespace, args.name, args.selector),
  )
  handle("k8s:deployment:rollback", (c, args) =>
    rollbackDeployment(c.appsV1, args.namespace, args.name, args.revision),
  )

  handle("k8s:statefulset:restart", (c, args) =>
    restartStatefulSet(c.appsV1, args.namespace, args.name),
  )

  handle("k8s:statefulset:scale", (c, args) =>
    scaleStatefulSet(c.appsV1, args.namespace, args.name, args.replicas),
  )
  handle("k8s:replicaset:scale", (c, args) =>
    scaleReplicaSet(c.appsV1, args.namespace, args.name, args.replicas),
  )

  handle("k8s:daemonset:restart", (c, args) =>
    restartDaemonSet(c.appsV1, args.namespace, args.name),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
