import {
  checkAccess,
  getClusterRole,
  getRole,
  getRoleSubjects,
  getSubjectPermissions,
  listClusterRoleBindings,
  listClusterRoles,
  listRoleBindings,
  listRoles,
  listSelfRules,
} from "../k8s-handlers"
import { GetContextClients } from "./context-clients"

export function registerRbacHandlers(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
): void {
  const handle = contextHandler(ipcMain, getContextClients)
  handle("k8s:roles:list", (c, args) =>
    listRoles(c.rbacV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:clusterroles:list", (c, args) =>
    listClusterRoles(c.rbacV1, args?.labelSelector),
  )
  handle("k8s:rolebindings:list", (c, args) =>
    listRoleBindings(c.rbacV1, args?.namespace, args?.labelSelector),
  )
  handle("k8s:clusterrolebindings:list", (c, args) =>
    listClusterRoleBindings(c.rbacV1, args?.labelSelector),
  )

  // The list handlers above return rule counts; these fetch the rules.
  handle("k8s:role:get", (c, args) =>
    getRole(c.rbacV1, args.namespace, args.name),
  )
  handle("k8s:clusterrole:get", (c, args) =>
    getClusterRole(c.rbacV1, args.name),
  )

  // Access review. The first two are answered by the API server's authorizer,
  // the last two by walking the bindings ourselves.
  handle("k8s:access:review", (c, args) =>
    checkAccess(c.authorizationV1, args.request),
  )
  handle("k8s:access:selfrules", (c, args) =>
    listSelfRules(c.authorizationV1, args.namespace),
  )
  handle("k8s:access:subject", (c, args) =>
    getSubjectPermissions(c.rbacV1, args.subject),
  )
  handle("k8s:access:rolesubjects", (c, args) =>
    getRoleSubjects(c.rbacV1, {
      kind: args.kind,
      name: args.name,
      namespace: args.namespace,
    }),
  )
}
import { contextHandler, TypedIpcMain } from "./typed-ipc"
