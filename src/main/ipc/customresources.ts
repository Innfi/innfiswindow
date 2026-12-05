import {
  getCustomResource,
  listCRDs,
  listCustomResources,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerCustomResourceHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:crds:list", (c, args) =>
    listCRDs(c.apiextensionsV1, args?.labelSelector),
  )
  handle("k8s:customresources:list", (c, args) =>
    listCustomResources(
      c.customObjects,
      args.ref,
      args.printerColumns ?? [],
      args.namespace,
      args.labelSelector,
    ),
  )
  handle("k8s:customresource:get", (c, args) =>
    getCustomResource(
      c.customObjects,
      args.ref,
      args.name,
      args.printerColumns ?? [],
      args.namespace,
    ),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
