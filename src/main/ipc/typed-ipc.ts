import { IpcMainEvent, IpcMainInvokeEvent, WebContents } from "electron"

import {
  IpcEventChannel,
  IpcEventMap,
  IpcInvokeArgs,
  IpcInvokeChannel,
  IpcInvokeResult,
  IpcSendChannel,
  IpcSendMap,
} from "../../shared/ipc"
import { ApiClients, GetContextClients } from "./context-clients"

/**
 * `ipcMain` narrowed to the channels in `src/shared/ipc.ts`: a handler for a
 * channel the map does not name, one that reads arguments the renderer does
 * not send, or one that answers with another shape does not compile. Plain
 * `ipcMain` (and the `withAuthRetry` wrapper) is assignable to it.
 */
export interface TypedIpcMain {
  handle<C extends IpcInvokeChannel>(
    channel: C,
    listener: (
      event: IpcMainInvokeEvent,
      ...args: IpcInvokeArgs<C>
    ) => IpcInvokeResult<C> | Promise<IpcInvokeResult<C>>,
  ): void
  on<C extends IpcSendChannel>(
    channel: C,
    listener: (event: IpcMainEvent, payload: IpcSendMap[C]) => void,
  ): unknown
}

/** `webContents.send`, held to the same contract as the handlers. */
export function sendToRenderer<C extends IpcEventChannel>(
  target: WebContents | null | undefined,
  channel: C,
  payload: IpcEventMap[C],
): void {
  target?.send(channel, payload)
}

/**
 * `handle` for a handler that talks to one cluster: it is given that context's
 * API clients instead of the event, so a handler cannot reach for the default
 * context by accident. The context is read from the first argument's
 * `contextName`, as `withAuthRetry` reads it; the arguments are typed from the
 * channel's entry in `src/shared/ipc.ts`.
 */
export function contextHandler(
  ipcMain: TypedIpcMain,
  getContextClients: GetContextClients,
) {
  return function handle<C extends IpcInvokeChannel>(
    channel: C,
    run: (
      clients: ApiClients,
      ...args: IpcInvokeArgs<C>
    ) => IpcInvokeResult<C> | Promise<IpcInvokeResult<C>>,
  ): void {
    ipcMain.handle(channel, (_e, ...args) => {
      const first = args[0] as { contextName?: string } | null | undefined
      return run(getContextClients(first?.contextName), ...args)
    })
  }
}
