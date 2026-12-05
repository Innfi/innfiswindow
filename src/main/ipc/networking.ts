import {
  getEndpoint,
  getEndpointSlice,
  getIngress,
  getNetworkPolicy,
  listEndpoints,
  listEndpointSlices,
  listIngressClasses,
  listIngresses,
  listNetworkPolicies,
  listServices,
  traceConnection,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerNetworkingHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:services:list", (c, args) =>
    listServices(c.coreV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:ingresses:list", (c, args) =>
    listIngresses(c.networkingV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:ingressclasses:list", (c, args) =>
    listIngressClasses(c.networkingV1, args?.labelSelector),
  )
  handle("k8s:connection:trace", (c, args) =>
    traceConnection(c, args.kind, args.namespace, args.name),
  )
  handle("k8s:networkpolicies:list", (c, args) =>
    listNetworkPolicies(c.networkingV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:endpoints:list", (c, args) =>
    listEndpoints(c.coreV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:endpointslices:list", (c, args) =>
    listEndpointSlices(c.discoveryV1, args?.namespace, args?.labelSelector),
  )

  // The list handlers above return counts and summaries; these fetch the rules
  // and addresses behind them.
  handle("k8s:ingress:get", (c, args) =>
    getIngress(c.networkingV1, args.namespace, args.name),
  )
  handle("k8s:networkpolicy:get", (c, args) =>
    getNetworkPolicy(c.networkingV1, args.namespace, args.name),
  )
  handle("k8s:endpoint:get", (c, args) =>
    getEndpoint(c.coreV1, args.namespace, args.name),
  )
  handle("k8s:endpointslice:get", (c, args) =>
    getEndpointSlice(c.discoveryV1, args.namespace, args.name),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
