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
  ipcMain.handle(
    "k8s:configmaps:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listConfigMaps(
        getContextClients(args?.contextName).coreV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:secrets:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
        fieldSelector?: string
      },
    ) =>
      listSecrets(
        getContextClients(args?.contextName).coreV1,
        args?.namespace,
        args?.labelSelector,
        args?.fieldSelector,
      ),
  )
  ipcMain.handle(
    "k8s:serviceaccounts:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listServiceAccounts(
        getContextClients(args?.contextName).coreV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )

  // Only these fetch `data`; the list handlers above return key names alone.
  ipcMain.handle(
    "k8s:configmap:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getConfigMap(
        getContextClients(args.contextName).coreV1,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:secret:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getSecret(
        getContextClients(args.contextName).coreV1,
        args.namespace,
        args.name,
      ),
  )
}
import { TypedIpcMain } from "./typed-ipc"
