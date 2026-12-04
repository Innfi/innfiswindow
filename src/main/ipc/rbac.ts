import { AccessReviewRequest, AccessSubject } from "../handlers/types"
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
  ipcMain.handle(
    "k8s:roles:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listRoles(
        getContextClients(args?.contextName).rbacV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:clusterroles:list",
    (_e, args?: { contextName?: string; labelSelector?: string }) =>
      listClusterRoles(
        getContextClients(args?.contextName).rbacV1,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:rolebindings:list",
    (
      _e,
      args?: {
        contextName?: string
        namespace?: string
        labelSelector?: string
      },
    ) =>
      listRoleBindings(
        getContextClients(args?.contextName).rbacV1,
        args?.namespace,
        args?.labelSelector,
      ),
  )
  ipcMain.handle(
    "k8s:clusterrolebindings:list",
    (_e, args?: { contextName?: string; labelSelector?: string }) =>
      listClusterRoleBindings(
        getContextClients(args?.contextName).rbacV1,
        args?.labelSelector,
      ),
  )

  // The list handlers above return rule counts; these fetch the rules.
  ipcMain.handle(
    "k8s:role:get",
    (_e, args: { contextName?: string; namespace: string; name: string }) =>
      getRole(
        getContextClients(args.contextName).rbacV1,
        args.namespace,
        args.name,
      ),
  )
  ipcMain.handle(
    "k8s:clusterrole:get",
    (_e, args: { contextName?: string; name: string }) =>
      getClusterRole(getContextClients(args.contextName).rbacV1, args.name),
  )

  // Access review. The first two are answered by the API server's authorizer,
  // the last two by walking the bindings ourselves.
  ipcMain.handle(
    "k8s:access:review",
    (_e, args: { contextName?: string; request: AccessReviewRequest }) =>
      checkAccess(
        getContextClients(args.contextName).authorizationV1,
        args.request,
      ),
  )
  ipcMain.handle(
    "k8s:access:selfrules",
    (_e, args: { contextName?: string; namespace: string }) =>
      listSelfRules(
        getContextClients(args.contextName).authorizationV1,
        args.namespace,
      ),
  )
  ipcMain.handle(
    "k8s:access:subject",
    (_e, args: { contextName?: string; subject: AccessSubject }) =>
      getSubjectPermissions(
        getContextClients(args.contextName).rbacV1,
        args.subject,
      ),
  )
  ipcMain.handle(
    "k8s:access:rolesubjects",
    (
      _e,
      args: {
        contextName?: string
        kind: "Role" | "ClusterRole"
        name: string
        namespace: string
      },
    ) =>
      getRoleSubjects(getContextClients(args.contextName).rbacV1, {
        kind: args.kind,
        name: args.name,
        namespace: args.namespace,
      }),
  )
}
import { TypedIpcMain } from "./typed-ipc"
