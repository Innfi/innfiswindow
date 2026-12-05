import {
  getHPA,
  listHPAs,
  updateHPAMetrics,
  updateHPAReplicas,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerAutoscalingHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:hpas:list", (c, args) =>
    listHPAs(c.autoscalingV2, args?.namespace, args?.labelSelector),
  )
  handle("k8s:hpa:get", (c, args) =>
    getHPA(c.autoscalingV2, args.namespace, args.name),
  )
  handle("k8s:hpa:replicas:update", (c, args) =>
    updateHPAReplicas(c.autoscalingV2, args.namespace, args.name, {
      minReplicas: args.minReplicas,
      maxReplicas: args.maxReplicas,
    }),
  )
  handle("k8s:hpa:metrics:update", (c, args) =>
    updateHPAMetrics(c.autoscalingV2, args.namespace, args.name, args.metrics),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
