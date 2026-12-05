import { KubeConfig } from "@kubernetes/client-node"

import {
  checkConnection,
  drainNode,
  getClusterType,
  getCurrentContext,
  getNodeMetrics,
  listContexts,
  listNamespaces,
  listNodes,
  setNodeSchedulable,
  updateNodeLabels,
  updateNodeTaints,
} from "../k8s-handlers"
import { GetContextClients, InvalidateContext } from "./context-clients"

export function registerClusterHandlers(
  ipcMain: TypedIpcMain,
  kc: KubeConfig,
  getContextClients: GetContextClients,
  invalidateContext: InvalidateContext,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  ipcMain.handle("k8s:contexts:list", () => listContexts(kc))
  ipcMain.handle("k8s:context:current", () => getCurrentContext(kc))
  ipcMain.handle("k8s:cluster:type", () => getClusterType(kc))
  handle("k8s:namespaces:list", (c, args) =>
    listNamespaces(c.coreV1, args?.labelSelector, args?.fieldSelector),
  )
  handle("k8s:nodes:list", (c, args) =>
    listNodes(c.coreV1, args?.labelSelector, args?.fieldSelector),
  )
  handle("k8s:node:metrics", (c) => getNodeMetrics(c.customObjects))
  handle("k8s:node:cordon", (c, args) =>
    setNodeSchedulable(c.coreV1, args.name, args.schedulable),
  )
  handle("k8s:node:drain", (c, args) =>
    drainNode(c.coreV1, args.name, args.options),
  )
  handle("k8s:node:labels:update", (c, args) =>
    updateNodeLabels(c.coreV1, args.name, args.update),
  )
  handle("k8s:node:taints:update", (c, args) =>
    updateNodeTaints(c.coreV1, args.name, args.taints),
  )
  handle("k8s:connection:check", (c) => checkConnection(c.coreV1))
  // Reconnect: drop any cached client so the exec credential plugin re-runs,
  // then probe again. Not `handle`: that resolves the clients before the
  // handler runs, which would probe with the client just invalidated.
  ipcMain.handle("k8s:connection:reconnect", (_e, args) => {
    invalidateContext(args?.contextName)
    return checkConnection(getContextClients(args?.contextName).coreV1)
  })
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
