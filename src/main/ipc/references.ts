import { getResourceRelations } from "../k8s-handlers"
import { GetContextClients, GetKubeConfig } from "./context-clients"

export function registerReferenceHandlers(
  ipcMain: TypedIpcMain,
  getKubeConfig: GetKubeConfig,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:references:get", (c, args) =>
    getResourceRelations(getKubeConfig(args.contextName), c, {
      apiVersion: args.apiVersion,
      kind: args.kind,
      name: args.name,
      namespace: args.namespace,
    }),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
