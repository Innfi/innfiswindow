import { useCallback, useEffect, useState } from "react"

import {
  CollapsibleSection,
  useSectionCollapsed,
} from "../../components/ui/CollapsibleSection"
import { ResourceLink } from "../../components/ui/ResourceLink"
import { normalizeIpcError } from "../../lib/ipc-error"
import { cn } from "../../lib/utils"
import { useAppStore } from "../../store/app.store"
import {
  K8sConnectionTrace,
  K8sTraceBackend,
  K8sTraceCheck,
  K8sTraceStatus,
} from "../types/k8s"

const STATUS_STYLE: Record<
  K8sTraceStatus,
  { mark: string; className: string }
> = {
  ok: { mark: "✓", className: "text-green-600 dark:text-green-400" },
  warn: { mark: "!", className: "text-yellow-600 dark:text-yellow-400" },
  fail: { mark: "✕", className: "text-destructive" },
}

function StatusMark({ status }: { status: K8sTraceStatus }): JSX.Element {
  const style = STATUS_STYLE[status]
  return (
    <span className={cn("w-3 shrink-0 text-center font-bold", style.className)}>
      {style.mark}
    </span>
  )
}

function CheckLine({ check }: { check: K8sTraceCheck }): JSX.Element {
  return (
    <div className="flex items-baseline gap-1.5 text-xs">
      <StatusMark status={check.status} />
      <span className="break-words">{check.message}</span>
    </div>
  )
}

function BackendCard({
  backend,
  namespace,
  showService,
}: {
  backend: K8sTraceBackend
  namespace: string
  showService: boolean
}): JSX.Element {
  return (
    <div className="rounded border p-2 space-y-1">
      <div className="flex items-baseline gap-1.5 text-xs">
        <StatusMark status={backend.status} />
        <span className="font-mono break-all">{backend.route}</span>
        {showService && (
          <>
            <span className="text-muted-foreground">→</span>
            <ResourceLink
              kind="Service"
              name={backend.service}
              namespace={namespace}
              className="font-mono break-all"
            >
              {backend.service}
              {backend.port ? `:${backend.port}` : ""}
            </ResourceLink>
          </>
        )}
      </div>

      <div className="pl-4 space-y-0.5">
        {backend.checks.map((check, i) => (
          <CheckLine key={i} check={check} />
        ))}
      </div>

      {backend.pods.length > 0 && (
        <div className="pl-4 space-y-0.5">
          <div className="text-xs font-medium text-muted-foreground">Pods</div>
          {backend.pods.map((pod) => (
            <div key={pod.name} className="space-y-0.5">
              <div className="flex items-baseline gap-1.5 text-xs">
                <StatusMark status={pod.status} />
                <ResourceLink
                  kind="Pod"
                  name={pod.name}
                  namespace={namespace}
                  className="font-mono break-all"
                />
                <span className="ml-auto shrink-0 text-muted-foreground">
                  {pod.ready ? "ready" : "not ready"}
                  {pod.inEndpoints === null
                    ? ""
                    : pod.inEndpoints
                      ? " · in endpoints"
                      : " · not in endpoints"}
                </span>
              </div>
              {pod.checks.length > 0 && (
                <div className="pl-4 space-y-0.5">
                  {pod.checks.map((check, i) => (
                    <CheckLine key={i} check={check} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {backend.nearMisses.length > 0 && (
        <div className="pl-4 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">
            Near misses — pods sharing some selector labels
          </div>
          {backend.nearMisses.map((miss) => (
            <div key={miss.pod} className="text-xs space-y-0.5">
              <ResourceLink
                kind="Pod"
                name={miss.pod}
                namespace={namespace}
                className="font-mono break-all"
              />
              <table className="ml-4 text-xs">
                <tbody>
                  {miss.mismatches.map((mm) => (
                    <tr key={mm.key}>
                      <td className="pr-2 font-mono text-muted-foreground">
                        {mm.key}
                      </td>
                      <td className="pr-2 font-mono">
                        wants{" "}
                        <span className="text-foreground">{mm.expected}</span>
                      </td>
                      <td className="font-mono text-destructive">
                        {mm.actual === null ? "missing" : `has ${mm.actual}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Whether traffic gets from this Ingress or Service to a pod, hop by hop:
 * the class and TLS of an Ingress, the Service port each path names, the pods
 * the selector picks (and the ones it nearly picks), and their place in the
 * EndpointSlices. Folded, it reads nothing.
 */
export function ConnectionTraceSection({
  kind,
  name,
  namespace,
  collapsibleId,
}: {
  kind: "Ingress" | "Service"
  name: string
  namespace: string
  collapsibleId: string
}): JSX.Element {
  const selectedContext = useAppStore((s) => s.selectedContext)
  const [collapsed] = useSectionCollapsed(collapsibleId)
  const [trace, setTrace] = useState<K8sConnectionTrace | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    window.api.k8s
      .traceConnection({
        contextName: selectedContext ?? undefined,
        kind,
        namespace,
        name,
      })
      .then((result) => {
        setTrace(result)
        setLoading(false)
      })
      .catch((err) => {
        setError(normalizeIpcError(err))
        setTrace(null)
        setLoading(false)
      })
  }, [selectedContext, kind, namespace, name])

  useEffect(() => {
    if (collapsed) return
    load()
  }, [load, collapsed])

  const refresh = (
    <button
      onClick={load}
      className="text-xs text-muted-foreground hover:text-foreground"
    >
      Refresh
    </button>
  )

  return (
    <CollapsibleSection
      id={collapsibleId}
      title="Connection trace"
      subtle
      right={refresh}
    >
      {loading && <p className="text-xs text-muted-foreground">Tracing…</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {!loading && !error && trace && (
        <div className="space-y-2">
          <div className="flex items-baseline gap-1.5 text-xs font-medium">
            <StatusMark status={trace.status} />
            {trace.status === "ok"
              ? "Traffic can reach a ready pod on every route"
              : trace.status === "warn"
                ? "Reachable, with warnings"
                : "At least one route cannot reach a ready pod"}
          </div>

          {trace.checks.length > 0 && (
            <div className="rounded border p-2 space-y-0.5">
              <div className="text-xs font-medium text-muted-foreground">
                {trace.kind}
              </div>
              {trace.checks.map((check, i) => (
                <CheckLine key={i} check={check} />
              ))}
            </div>
          )}

          {trace.backends.length === 0 && trace.errors.length === 0 && (
            <p className="text-xs text-muted-foreground italic">
              No Service backends to trace
            </p>
          )}
          {trace.backends.map((backend, i) => (
            <BackendCard
              key={`${backend.route}/${backend.service}/${i}`}
              backend={backend}
              namespace={trace.namespace}
              showService={trace.kind === "Ingress"}
            />
          ))}

          {trace.errors.map((err) => (
            <p
              key={err}
              className="text-xs text-yellow-600 dark:text-yellow-400"
            >
              Partial: {err}
            </p>
          ))}
        </div>
      )}
    </CollapsibleSection>
  )
}
