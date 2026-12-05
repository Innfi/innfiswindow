import {
  getMutatingWebhookConfiguration,
  getValidatingWebhookConfiguration,
  listLimitRanges,
  listMutatingWebhookConfigurations,
  listPDBs,
  listPriorityClasses,
  listResourceQuotas,
  listValidatingWebhookConfigurations,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerGovernanceHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:resourcequotas:list", (c, args) =>
    listResourceQuotas(c.coreV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:limitranges:list", (c, args) =>
    listLimitRanges(c.coreV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:pdbs:list", (c, args) =>
    listPDBs(c.policyV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:priorityclasses:list", (c, args) =>
    listPriorityClasses(c.schedulingV1, args?.labelSelector),
  )
  handle("k8s:validatingwebhookconfigurations:list", (c, args) =>
    listValidatingWebhookConfigurations(
      c.admissionregistrationV1,
      args?.labelSelector,
    ),
  )
  handle("k8s:validatingwebhookconfiguration:get", (c, args) =>
    getValidatingWebhookConfiguration(c.admissionregistrationV1, args.name),
  )
  handle("k8s:mutatingwebhookconfigurations:list", (c, args) =>
    listMutatingWebhookConfigurations(
      c.admissionregistrationV1,
      args?.labelSelector,
    ),
  )
  handle("k8s:mutatingwebhookconfiguration:get", (c, args) =>
    getMutatingWebhookConfiguration(c.admissionregistrationV1, args.name),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
