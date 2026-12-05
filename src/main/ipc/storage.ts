import {
  expandPVC,
  listPVCs,
  listPVs,
  listStorageClasses,
  listVolumeSnapshotClasses,
  listVolumeSnapshots,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerStorageHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:pvs:list", (c, args) => listPVs(c.coreV1, args?.labelSelector))
  handle("k8s:pvcs:list", (c, args) => {
    return listPVCs(c.coreV1, args?.namespace, c.storageV1, args?.labelSelector)
  })
  handle("k8s:pvc:expand", (c, args) => {
    return expandPVC(
      c.coreV1,
      c.storageV1,
      args.namespace,
      args.name,
      args.storage,
    )
  })
  handle("k8s:storageclasses:list", (c, args) =>
    listStorageClasses(c.storageV1, args?.labelSelector),
  )
  handle("k8s:volumesnapshots:list", (c, args) =>
    listVolumeSnapshots(c.customObjects, args?.namespace, args?.labelSelector),
  )
  handle("k8s:volumesnapshotclasses:list", (c, args) =>
    listVolumeSnapshotClasses(c.customObjects, args?.labelSelector),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
