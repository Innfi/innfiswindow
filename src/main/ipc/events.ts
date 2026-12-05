import { listEvents, listEventsForResource } from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerEventsHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:events:list", (c, args) =>
    listEvents(
      c.coreV1,
      args?.namespace,
      args?.labelSelector,
      args?.fieldSelector,
    ),
  )

  handle("k8s:events:for-resource", (c, args) =>
    listEventsForResource(c.coreV1, args.namespace, args.name, args.kind),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
