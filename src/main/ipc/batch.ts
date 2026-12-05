import {
  listCronJobs,
  listJobs,
  restartJob,
  setCronJobSuspend,
  setJobSuspend,
  triggerCronJob,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerBatchHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:jobs:list", (c, args) =>
    listJobs(c.batchV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:cronjobs:list", (c, args) =>
    listCronJobs(c.batchV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:job:restart", (c, args) =>
    restartJob(c.batchV1, args.namespace, args.name),
  )
  handle("k8s:job:suspend", (c, args) =>
    setJobSuspend(c.batchV1, args.namespace, args.name, args.suspend),
  )
  handle("k8s:cronjob:suspend", (c, args) =>
    setCronJobSuspend(c.batchV1, args.namespace, args.name, args.suspend),
  )
  handle("k8s:cronjob:trigger", (c, args) =>
    triggerCronJob(c.batchV1, args.namespace, args.name),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
