import type {
  TraceBackend,
  TraceCheck,
  TraceLabelMismatch,
  TraceNearMiss,
  TracePod,
  TraceStatus,
} from "./k8s"

/**
 * The connection trace: why traffic does or does not get from an Ingress (or a
 * Service) to a pod. The handler reads the objects; everything here is a pure
 * function over plain shapes, so each rule can be pinned in a test rather than
 * argued against a cluster.
 *
 * Each link is checked the way the cluster itself resolves it: an Ingress port
 * against the Service's `port`/`name`, the Service selector against pod
 * labels, a named `targetPort` against container port names, and readiness
 * against what the EndpointSlices actually carry.
 */

export interface TraceServicePortInput {
  name?: string
  port: number
  protocol: string
  /** As written; unset means "same as `port`". */
  targetPort?: number | string
}

export interface TraceServiceInput {
  name: string
  type: string
  externalName?: string
  selector: Record<string, string>
  ports: TraceServicePortInput[]
}

export interface TracePodInput {
  name: string
  labels: Record<string, string>
  ready: boolean
  terminating: boolean
  /** Terminal pods (Succeeded/Failed) never serve and are left out of both
   *  the matched set and the near misses. */
  phase: string
  containerPorts: { name?: string; containerPort: number }[]
}

export interface TraceEndpointInput {
  podName?: string
  address: string
  ready: boolean
}

export interface TraceSliceInput {
  serviceName: string
  endpoints: TraceEndpointInput[]
}

export interface TraceBackendInput {
  route: string
  serviceName: string
  /** How the referrer names the Service port: a number matches `port`, a
   *  string matches the port's `name`. */
  port: number | string
  service: TraceServiceInput | null
  pods: TracePodInput[]
  /** `null` when the slices could not be read: endpoint checks are skipped
   *  rather than reported as "no endpoints". */
  slices: TraceSliceInput[] | null
  /** True when the pod list was cut off, so "no pod matches" may be wrong. */
  podsTruncated: boolean
}

/** Pods listed per backend. The trace is a diagnosis, not a pod list. */
export const MAX_TRACE_PODS = 50
/** Near misses listed per backend: the closest few are the useful ones. */
export const MAX_NEAR_MISSES = 5

const RANK: Record<TraceStatus, number> = { ok: 0, warn: 1, fail: 2 }

export function worstStatus(statuses: TraceStatus[]): TraceStatus {
  return statuses.reduce<TraceStatus>(
    (worst, s) => (RANK[s] > RANK[worst] ? s : worst),
    "ok",
  )
}

function check(status: TraceStatus, message: string): TraceCheck {
  return { status, message }
}

export function formatSelector(selector: Record<string, string>): string {
  return Object.entries(selector)
    .map(([k, v]) => `${k}=${v}`)
    .join(",")
}

/** The selector keys `labels` gets wrong; empty when the pod matches. */
export function labelMismatches(
  selector: Record<string, string>,
  labels: Record<string, string>,
): TraceLabelMismatch[] {
  return Object.entries(selector)
    .filter(([key, value]) => labels[key] !== value)
    .map(([key, expected]) => ({
      key,
      expected,
      actual: key in labels ? labels[key] : null,
    }))
}

/** Pods that share at least one selector key but are kept out by others,
 *  closest first. A pod sharing no key at all is unrelated, not a miss. */
export function findNearMisses(
  selector: Record<string, string>,
  pods: TracePodInput[],
): TraceNearMiss[] {
  const keys = Object.keys(selector)
  if (keys.length === 0) return []
  return pods
    .map((pod) => ({
      pod,
      mismatches: labelMismatches(selector, pod.labels),
    }))
    .filter(
      ({ pod, mismatches }) =>
        mismatches.length > 0 && keys.some((key) => key in pod.labels),
    )
    .sort(
      (a, b) =>
        a.mismatches.length - b.mismatches.length ||
        a.pod.name.localeCompare(b.pod.name),
    )
    .slice(0, MAX_NEAR_MISSES)
    .map(({ pod, mismatches }) => ({ pod: pod.name, mismatches }))
}

/** The Service port a referrer names — by number against `port`, by string
 *  against `name`, the way the Ingress controller resolves it. */
export function resolveServicePort(
  service: TraceServiceInput,
  port: number | string,
): TraceServicePortInput | null {
  if (typeof port === "number") {
    return service.ports.find((p) => p.port === port) ?? null
  }
  const asNumber = /^\d+$/.test(port) ? Number(port) : null
  return (
    service.ports.find((p) =>
      asNumber !== null ? p.port === asNumber : p.name === port,
    ) ?? null
  )
}

function describePorts(service: TraceServiceInput): string {
  if (service.ports.length === 0) return "none"
  return service.ports
    .map((p) => (p.name ? `${p.port} (${p.name})` : String(p.port)))
    .join(", ")
}

/** Checks the resolved `targetPort` against one pod's container ports. A
 *  named one must exist — the endpoints controller drops the pod otherwise. A
 *  numbered one need not be declared, so a missing declaration only warns. */
function targetPortChecks(
  targetPort: number | string,
  pod: TracePodInput,
): TraceCheck[] {
  if (typeof targetPort === "string") {
    const found = pod.containerPorts.find((p) => p.name === targetPort)
    return found
      ? []
      : [
          check(
            "fail",
            `No container port named "${targetPort}" — the endpoints controller leaves this pod out`,
          ),
        ]
  }
  if (pod.containerPorts.length === 0) return []
  if (pod.containerPorts.some((p) => p.containerPort === targetPort)) return []
  const declared = pod.containerPorts.map((p) => p.containerPort).join(", ")
  return [
    check(
      "warn",
      `No container declares port ${targetPort} (declared: ${declared}) — fine only if the process listens there anyway`,
    ),
  ]
}

function podsInSlices(slices: TraceSliceInput[]): Set<string> {
  const names = new Set<string>()
  for (const slice of slices) {
    for (const endpoint of slice.endpoints) {
      if (endpoint.podName) names.add(endpoint.podName)
    }
  }
  return names
}

function readyAddresses(slices: TraceSliceInput[]): number {
  const addresses = new Set<string>()
  for (const slice of slices) {
    for (const endpoint of slice.endpoints) {
      if (endpoint.ready) addresses.add(endpoint.address)
    }
  }
  return addresses.size
}

function tracePod(
  pod: TracePodInput,
  targetPort: number | string,
  endpointPods: Set<string> | null,
): TracePod {
  const checks: TraceCheck[] = []
  if (pod.terminating) {
    checks.push(check("warn", "Terminating — being removed from endpoints"))
  } else if (!pod.ready) {
    checks.push(
      check("fail", "Not ready — readiness keeps it out of the endpoints"),
    )
  }
  checks.push(...targetPortChecks(targetPort, pod))

  const inEndpoints = endpointPods ? endpointPods.has(pod.name) : null
  if (pod.ready && !pod.terminating && inEndpoints === false) {
    checks.push(
      check(
        "warn",
        "Ready but absent from the EndpointSlices — propagation lag, or a port mismatch",
      ),
    )
  }
  return {
    name: pod.name,
    ready: pod.ready,
    inEndpoints,
    status: worstStatus(checks.map((c) => c.status)),
    checks,
  }
}

/** One Service as a backend, from the port the referrer names down to the
 *  pods behind it. */
export function traceBackend(input: TraceBackendInput): TraceBackend {
  const { service, route, serviceName } = input
  const port = String(input.port)
  const base = {
    route,
    service: serviceName,
    port,
    targetPort: null,
    selector: service?.selector ?? {},
    pods: [],
    nearMisses: [],
  }

  if (!service) {
    return {
      ...base,
      status: "fail",
      checks: [check("fail", `Service "${serviceName}" does not exist`)],
    }
  }

  if (service.type === "ExternalName") {
    return {
      ...base,
      status: "ok",
      checks: [
        check(
          "ok",
          `ExternalName → ${service.externalName || "(unset)"}; DNS alias, no pods involved`,
        ),
      ],
    }
  }

  const checks: TraceCheck[] = []
  const servicePort = resolveServicePort(service, input.port)
  if (!servicePort) {
    checks.push(
      check(
        "fail",
        `Service has no port ${typeof input.port === "number" ? input.port : `"${input.port}"`} (has: ${describePorts(service)})`,
      ),
    )
    return { ...base, status: "fail", checks }
  }
  const targetPort = servicePort.targetPort ?? servicePort.port
  checks.push(
    check(
      "ok",
      `Port ${servicePort.port}/${servicePort.protocol} → targetPort ${targetPort}`,
    ),
  )

  const slices = input.slices
    ? input.slices.filter((s) => s.serviceName === serviceName)
    : null
  const live = input.pods.filter(
    (p) => p.phase !== "Succeeded" && p.phase !== "Failed",
  )

  let pods: TracePod[] = []
  let nearMisses: TraceNearMiss[] = []
  const selector = service.selector
  if (Object.keys(selector).length === 0) {
    checks.push(
      check(
        "warn",
        "No selector — endpoints must be managed by hand (or by an operator)",
      ),
    )
  } else {
    const matched = live.filter(
      (p) => labelMismatches(selector, p.labels).length === 0,
    )
    if (matched.length === 0) {
      checks.push(
        check(
          input.podsTruncated ? "warn" : "fail",
          `No pod matches selector ${formatSelector(selector)}${input.podsTruncated ? " among the pods read (list was cut off)" : ""}`,
        ),
      )
      nearMisses = findNearMisses(selector, live)
    } else {
      checks.push(
        check(
          "ok",
          `${matched.length} pod${matched.length === 1 ? "" : "s"} match selector ${formatSelector(selector)}`,
        ),
      )
    }
    const endpointPods = slices ? podsInSlices(slices) : null
    pods = matched
      .slice(0, MAX_TRACE_PODS)
      .map((pod) => tracePod(pod, targetPort, endpointPods))
  }

  if (slices) {
    const ready = readyAddresses(slices)
    checks.push(
      ready === 0
        ? check(
            "fail",
            "No ready endpoints — requests through this Service fail (a 503 at the ingress)",
          )
        : check(
            "ok",
            `${ready} ready endpoint${ready === 1 ? "" : "s"} in EndpointSlices`,
          ),
    )
  }

  // A not-ready pod is the pod's problem, not the backend's, as long as
  // something else still serves: the ready-endpoint count above decides that.
  return {
    ...base,
    targetPort: String(targetPort),
    status: worstStatus(checks.map((c) => c.status)),
    checks,
    pods,
    nearMisses,
  }
}

export interface TraceIngressClassInput {
  /** `spec.ingressClassName`, `""` when unset. */
  className: string
  /** The deprecated `kubernetes.io/ingress.class` annotation, `""` when unset. */
  legacyClass: string
  /** `null` when IngressClasses could not be listed. */
  classes: { name: string; isDefault: boolean; controller: string }[] | null
}

/** Which controller, if any, will pick the Ingress up. */
export function ingressClassChecks(
  input: TraceIngressClassInput,
): TraceCheck[] {
  const { className, legacyClass, classes } = input
  if (className) {
    if (!classes) return []
    const found = classes.find((c) => c.name === className)
    return found
      ? [check("ok", `IngressClass "${className}" (${found.controller})`)]
      : [
          check(
            "fail",
            `IngressClass "${className}" does not exist — no controller will serve this`,
          ),
        ]
  }
  if (legacyClass) {
    return [
      check(
        "warn",
        `Class set only by the deprecated kubernetes.io/ingress.class annotation ("${legacyClass}")`,
      ),
    ]
  }
  if (!classes) return []
  const defaults = classes.filter((c) => c.isDefault)
  if (defaults.length === 1) {
    return [check("ok", `No class set; uses default "${defaults[0].name}"`)]
  }
  if (defaults.length > 1) {
    return [
      check(
        "warn",
        `No class set and ${defaults.length} classes claim default (${defaults.map((c) => c.name).join(", ")}) — admission rejects new Ingresses like this`,
      ),
    ]
  }
  return [
    check(
      "fail",
      "No class set and no default IngressClass — no controller may pick this up",
    ),
  ]
}
