import {
  getConfigMap,
  getSecret,
  listConfigMaps,
  listSecrets,
  listServiceAccounts,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerConfigHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:configmaps:list", (c, args) =>
    listConfigMaps(c.coreV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:secrets:list", (c, args) =>
    listSecrets(
      c.coreV1,
      args?.namespace,
      args?.labelSelector,
      args?.fieldSelector,
    ),
  )
  handle("k8s:serviceaccounts:list", (c, args) =>
    listServiceAccounts(c.coreV1, args?.namespace, args?.labelSelector),
  )

  // Only these fetch `data`; the list handlers above return key names alone.
  handle("k8s:configmap:get", (c, args) =>
    getConfigMap(c.coreV1, args.namespace, args.name),
  )
  handle("k8s:secret:get", (c, args) =>
    getSecret(c.coreV1, args.namespace, args.name),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
