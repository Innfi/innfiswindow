import { useEffect, useRef, useSyncExternalStore } from "react"

import { useAppStore } from "../../store/app.store"

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange)
  return () => document.removeEventListener("visibilitychange", onChange)
}

const isVisible = (): boolean => document.visibilityState !== "hidden"

/** Whether the window is on screen. Electron reports a minimized or hidden
 *  window as `hidden`, so polling stops while nobody can see the result. */
export function useDocumentVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, isVisible, () => true)
}

export interface PollingOptions {
  /** False stops the timer (a dialog is open, the data is watched instead, the
   *  source reported itself unavailable). Defaults to true. */
  enabled?: boolean
  /** A fixed period. Without one the poll follows the app's refresh setting,
   *  and "off" stops it. */
  intervalMs?: number
  /** A new value restarts the period, for callers that load on their own when
   *  their target changes and want the next tick a full period after that. */
  restartKey?: string
}

/**
 * Calls `fn` every period while enabled and while the window is visible. The
 * first load is the caller's: this only repeats it. Coming back to a window
 * that missed a tick while hidden runs `fn` once straight away, so the view is
 * not left a period stale. `fn` may change identity freely; the latest one is
 * called.
 */
export function usePolling(
  fn: () => unknown,
  { enabled = true, intervalMs, restartKey = "" }: PollingOptions = {},
): void {
  const refreshInterval = useAppStore((s) => s.refreshInterval)
  const visible = useDocumentVisible()
  const period =
    intervalMs ?? (refreshInterval === "off" ? null : refreshInterval * 1000)

  const fnRef = useRef(fn)
  fnRef.current = fn

  // When the period last began or fired, to tell on becoming visible whether
  // a tick was missed while hidden.
  const lastTickRef = useRef(Date.now())

  useEffect(() => {
    lastTickRef.current = Date.now()
  }, [restartKey])

  useEffect(() => {
    if (!enabled || period === null || !visible) return
    if (Date.now() - lastTickRef.current >= period) {
      lastTickRef.current = Date.now()
      fnRef.current()
    }
    const id = setInterval(() => {
      lastTickRef.current = Date.now()
      fnRef.current()
    }, period)
    return () => clearInterval(id)
  }, [enabled, period, visible, restartKey])
}
