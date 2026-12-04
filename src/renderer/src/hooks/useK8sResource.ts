import { useCallback, useEffect, useRef, useState } from "react"

import {
  isPermanentWatchError,
  WATCH_HEALTHY_MS,
  WatchEventMessage,
  WatchResource,
  watchRetryDelay,
} from "../../../shared/watch"
import { normalizeIpcError } from "../../lib/ipc-error"
import { useAppStore } from "../../store/app.store"

/** Watch-backed rows are addressed the way the store addresses a selected
 *  item: namespace (absent for a cluster-scoped kind like Node) plus name. */
interface Addressable {
  name?: string
  namespace?: string
}

const rowKey = (item: unknown): string => {
  const row = item as Addressable
  return `${row?.namespace ?? ""}/${row?.name ?? ""}`
}

/**
 * One batch of watch events applied to the rows in a single pass. Changed rows
 * are replaced in place — dropping and re-appending would make a row jump to
 * the bottom of the table every time it changed — new ones are appended, and
 * deleted ones filtered out.
 */
export function applyWatchEvents<T>(
  prev: T[],
  events: WatchEventMessage["events"],
): T[] {
  const index = new Map<string, number>()
  prev.forEach((row, i) => index.set(rowKey(row), i))
  const next = [...prev]
  let deleted: Set<number> | null = null
  for (const event of events) {
    const key = rowKey(event.item)
    const at = index.get(key)
    if (event.type === "delete") {
      if (at === undefined) continue
      ;(deleted ??= new Set()).add(at)
      index.delete(key)
      continue
    }
    if (at === undefined) {
      index.set(key, next.length)
      next.push(event.item as T)
    } else {
      next[at] = event.item as T
    }
  }
  if (deleted === null) return next
  const gone = deleted
  return next.filter((_, i) => !gone.has(i))
}

export function useK8sResource<T>(
  fetcher: (
    ctx?: string,
    ns?: string,
    labelSelector?: string,
    fieldSelector?: string,
  ) => Promise<T[]>,
  context: string | null,
  options?: {
    paused?: boolean
    namespace?: string | null
    /**
     * The app bar's label selector, in the canonical form the store holds. It
     * goes to the API server rather than being matched here: list summaries
     * carry no labels. "" (or omitted) lists everything.
     */
    labelSelector?: string
    /**
     * The app bar's field selector, in the canonical form the store holds, for
     * the kinds that index anything worth filtering on. Like the label
     * selector it is the API server's to answer; unlike it, an informer cannot
     * carry one, so a list with a field selector polls even when `watch` is
     * set.
     */
    fieldSelector?: string
    /**
     * Serve this list from a main-process informer instead of re-listing it on
     * every poll tick. The snapshot and the incremental updates are the same
     * shapes `fetcher` returns, and any failure — a role without the `watch`
     * verb, a dropped stream — falls back to polling `fetcher`. A dropped or
     * unreachable watch is tried again on a backoff; one the cluster refused
     * (403) is not, until the target changes.
     */
    watch?: WatchResource
  },
): {
  data: T[]
  loading: boolean
  error: string | null
  /** An explicit refresh — the Refresh button. Always re-lists. */
  reload: () => void
  /** What a view calls after its own write instead of `reload`. */
  reloadAfterWrite: () => void
  lastRefreshedAt: number | null
} {
  const [data, setData] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<number | null>(null)

  const refreshInterval = useAppStore((s) => s.refreshInterval)
  const paused = options?.paused ?? false
  // null means "all namespaces" — the fetcher then omits the namespace and the
  // handler falls back to a cluster-wide list.
  const namespace = options?.namespace ?? null
  // "" means unfiltered, which is what the handlers take an absent selector to
  // mean, so the two are collapsed here.
  const labelSelector = options?.labelSelector ?? ""
  const fieldSelector = options?.fieldSelector ?? ""
  const watch = options?.watch

  // True while the list is polling in place of a watch that failed or dropped.
  // A new target clears it; otherwise a timer does, after a backoff — except
  // when the cluster refused the watch outright, which no retry will change.
  const [watchFailed, setWatchFailed] = useState(false)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Consecutive failures of this target, for the backoff.
  const retryAttemptRef = useRef(0)

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current)
    retryTimerRef.current = null
  }, [])

  const watchFailedWith = useCallback(
    (message: string) => {
      setWatchFailed(true)
      clearRetryTimer()
      if (isPermanentWatchError(message)) return
      const delay = watchRetryDelay(retryAttemptRef.current++)
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null
        setWatchFailed(false)
      }, delay)
    },
    [clearRetryTimer],
  )

  // Another context, namespace or selector is another watch, and gets a fresh
  // attempt whatever happened to the last one.
  useEffect(() => {
    retryAttemptRef.current = 0
    setWatchFailed(false)
    return clearRetryTimer
  }, [watch, context, namespace, labelSelector, clearRetryTimer])

  // A watch is a background refresh, so "off" turns it off too. Pausing tears
  // the subscription down instead of buffering, so resuming re-lists rather
  // than leaving the view on a cache that stopped being updated.
  // `makeInformer` takes a label selector and nothing else, so a watch cannot
  // be narrowed by field; a field selector drops the list back to polling,
  // where the handler can pass it to the API server.
  const watching =
    watch !== undefined &&
    !watchFailed &&
    refreshInterval !== "off" &&
    fieldSelector === ""

  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const contextRef = useRef(context)
  contextRef.current = context

  const namespaceRef = useRef(namespace)
  namespaceRef.current = namespace

  const labelSelectorRef = useRef(labelSelector)
  labelSelectorRef.current = labelSelector

  const fieldSelectorRef = useRef(fieldSelector)
  fieldSelectorRef.current = fieldSelector

  // What the last subscription was for. Resuming from a pause re-subscribes to
  // the same target, and the rows on screen are still right for it until the
  // fresh snapshot lands — raising `loading` there would blank a watched list
  // every time a dialog closes.
  const watchTargetRef = useRef("")

  // Each list request takes a number; only the latest one may land. Without
  // this a slow response for the old namespace, or an older poll, could
  // overwrite the rows of a newer one.
  const loadSeqRef = useRef(0)
  const inFlightRef = useRef(false)

  const load = useCallback((silent = false) => {
    const seq = ++loadSeqRef.current
    inFlightRef.current = true
    if (!silent) setLoading(true)
    setError(null)
    fetcherRef
      .current(
        contextRef.current ?? undefined,
        namespaceRef.current ?? undefined,
        labelSelectorRef.current || undefined,
        fieldSelectorRef.current || undefined,
      )
      .then((result) => {
        if (seq !== loadSeqRef.current) return
        inFlightRef.current = false
        setData(result)
        setLastRefreshedAt(Date.now())
        setLoading(false)
      })
      .catch((err) => {
        if (seq !== loadSeqRef.current) return
        inFlightRef.current = false
        setError(normalizeIpcError(err))
        setLoading(false)
      })
  }, [])

  // A background tick while the last list is still out would only pile more
  // requests onto a slow API server; it waits for the next tick instead.
  const poll = useCallback(() => {
    if (!inFlightRef.current) load(true)
  }, [load])

  // Read inside the callbacks below so they stay stable across a watch
  // starting, failing, or being paused.
  const watchingRef = useRef(watching)
  watchingRef.current = watching

  // A watched list is already loaded, so a re-list would blank the table on
  // the way to the rows it is showing; it refreshes silently instead.
  const reload = useCallback(() => load(watchingRef.current), [load])

  /**
   * After a write of this view's own. A watched list gets the change from the
   * informer within milliseconds — re-listing would only race that event and
   * flash the table — so this does nothing there, and the event that follows
   * updates the row. A polled list re-lists silently rather than leaving the
   * row stale until the next tick.
   */
  const reloadAfterWrite = useCallback(() => {
    if (watchingRef.current) return
    load(true)
  }, [load])

  useEffect(() => {
    // While watching, the informer's snapshot is the initial load.
    if (watching) return
    load(false)
  }, [context, namespace, labelSelector, fieldSelector, watching, load])

  useEffect(() => {
    if (refreshInterval === "off" || paused || watching) return
    const ms = (refreshInterval as number) * 1000
    const id = setInterval(poll, ms)
    return () => clearInterval(id)
  }, [
    refreshInterval,
    paused,
    poll,
    context,
    namespace,
    labelSelector,
    fieldSelector,
    watching,
  ])

  useEffect(() => {
    if (!watching || watch === undefined || paused) return

    let cancelled = false
    let offEvent: (() => void) | null = null
    let offClosed: (() => void) | null = null
    let activeSubId: string | null = null

    const target = `${watch}|${context ?? ""}|${namespace ?? ""}|${labelSelector}`
    if (watchTargetRef.current !== target) {
      watchTargetRef.current = target
      setLoading(true)
    }
    window.api
      .startWatch({
        resource: watch,
        contextName: context ?? undefined,
        namespace: namespace ?? undefined,
        labelSelector: labelSelector || undefined,
      })
      .then(({ subId, items }) => {
        if (cancelled) {
          window.api.stopWatch({ subId }).catch(() => {})
          return
        }
        activeSubId = subId
        // The snapshot supersedes any list still out from before the watch.
        loadSeqRef.current++
        inFlightRef.current = false
        const establishedAt = Date.now()
        setData(items as T[])
        setError(null)
        setLoading(false)
        setLastRefreshedAt(Date.now())

        offEvent = window.api.onWatchEvent((message) => {
          if (message.subId !== subId || message.events.length === 0) return
          setData((prev) => applyWatchEvents(prev, message.events))
          setLastRefreshedAt(Date.now())
        })

        offClosed = window.api.onWatchClosed((message) => {
          if (message.subId !== subId) return
          // A watch that held for a while was healthy; this drop is a new
          // incident rather than the next step of an old backoff.
          if (Date.now() - establishedAt >= WATCH_HEALTHY_MS) {
            retryAttemptRef.current = 0
          }
          // Rows on screen stay put until the polling fallback replaces them.
          watchFailedWith(message.error)
        })
      })
      .catch((err) => {
        if (!cancelled) watchFailedWith(normalizeIpcError(err))
      })

    return () => {
      cancelled = true
      offEvent?.()
      offClosed?.()
      if (activeSubId) {
        window.api.stopWatch({ subId: activeSubId }).catch(() => {})
      }
    }
  }, [
    watching,
    watch,
    paused,
    context,
    namespace,
    labelSelector,
    watchFailedWith,
  ])

  return { data, loading, error, reload, reloadAfterWrite, lastRefreshedAt }
}
