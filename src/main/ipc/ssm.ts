import {
  deleteSsmTunnelConfig,
  getSsmTunnelSetup,
  listSsmTunnelContexts,
  runSsmPreflight,
  setSsmTunnelConfig,
} from "../handlers/ssm-tunnel"
import { GetKubeConfig } from "./context-clients"
import { TypedIpcMain } from "./typed-ipc"

/** Config and preflight only; starting the tunnel comes later. The default
 *  kubeconfig is read because it lists every context. */
export function registerSsmHandlers(
  ipcMain: TypedIpcMain,
  getKubeConfig: GetKubeConfig,
): void {
  ipcMain.handle("ssm:tunnel:setup", (_e, { contextName }) =>
    getSsmTunnelSetup(getKubeConfig(), contextName),
  )
  ipcMain.handle("ssm:tunnel:list", () => listSsmTunnelContexts())
  ipcMain.handle("ssm:tunnel:set", (_e, config) => setSsmTunnelConfig(config))
  ipcMain.handle("ssm:tunnel:delete", (_e, { contextName }) =>
    deleteSsmTunnelConfig(contextName),
  )
  ipcMain.handle("ssm:preflight:check", (_e, args) =>
    runSsmPreflight(getKubeConfig(), args),
  )
}
