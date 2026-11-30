import { load as yamlLoad } from "js-yaml"
import {
  CoreV1Api,
  DiscoveryV1Api,
  NetworkingV1Api,
  V1EndpointAddress,
  V1Endpoints,
  V1EndpointSlice,
  V1Ingress,
  V1IngressClass,
  V1NetworkPolicy,
  V1NetworkPolicyPeer,
  V1NetworkPolicyPort,
  V1Pod,
  V1Service,
} from "@kubernetes/client-node"

import {
  ingressClassChecks,
  traceBackend,
  TracePodInput,
  TraceServiceInput,
  TraceSliceInput,
  worstStatus,
} from "../../shared/connection-trace"
import { toResourceRef } from "./ref"
import { toIso } from "./time"
import {
  ConnectionTrace,
  EndpointAddress,
  EndpointInfo,
  EndpointSliceEndpoint,
  EndpointSliceInfo,
  EndpointSlicePortInfo,
  EndpointSliceSummary,
  EndpointSummary,
  IngressClassInfo,
  IngressClassParametersRef,
  IngressInfo,
  IngressSummary,
  NetworkPolicyInfo,
  NetworkPolicyRule,
  NetworkPolicySummary,
  ResourceRef,
  ServiceInfo,
  TraceBackend,
  TraceCheck,
  TraceStatus,
} from "./types"

export interface ServicePort {
  protocol: string
  port: number
  targetPort: number | string
}

export interface IngressRuleEntry {
  host: string
  path: string
  pathType: string
  serviceName: string
  servicePort: number | string
}

export interface IngressTLSEntry {
  hosts: string[]
  secretName: string
}

export async function listServices(
  api: CoreV1Api,
  namespace?: string,
  labelSelector?: string,
): Promise<ServiceInfo[]> {
  const res = namespace
    ? await api.listNamespacedService({ namespace, labelSelector })
    : await api.listServiceForAllNamespaces({ labelSelector })
  return res.items.map(mapService)
}

/** Shared by `listServices` and the services informer. */
export function mapService(svc: V1Service): ServiceInfo {
  const lbIngress = svc.status?.loadBalancer?.ingress ?? []
  const externalIP =
    lbIngress[0]?.ip ??
    lbIngress[0]?.hostname ??
    (svc.spec?.externalIPs ?? [])[0] ??
    ""
  const ports = (svc.spec?.ports ?? []).map((p) => ({
    name: p.name ?? "",
    protocol: p.protocol ?? "TCP",
    port: p.port,
    targetPort: String(p.targetPort ?? ""),
    nodePort: p.nodePort ?? null,
  }))
  return {
    name: svc.metadata?.name ?? "",
    namespace: svc.metadata?.namespace ?? "",
    type: svc.spec?.type ?? "ClusterIP",
    clusterIP: svc.spec?.clusterIP ?? "",
    externalIP,
    ports,
    creationTimestamp: toIso(svc.metadata?.creationTimestamp),
    selector: svc.spec?.selector ?? {},
    labels: svc.metadata?.labels ?? {},
    annotations: svc.metadata?.annotations ?? {},
    sessionAffinity: svc.spec?.sessionAffinity ?? "None",
    externalTrafficPolicy: svc.spec?.externalTrafficPolicy ?? "",
  }
}

export function mapIngressSummary(ing: V1Ingress): IngressSummary {
  const lbIngress = ing.status?.loadBalancer?.ingress ?? []
  const hasTLS = (ing.spec?.tls ?? []).length > 0
  return {
    name: ing.metadata?.name ?? "",
    namespace: ing.metadata?.namespace ?? "",
    ingressClassName: ing.spec?.ingressClassName ?? "",
    hosts:
      (ing.spec?.rules ?? [])
        .map((r) => r.host ?? "*")
        .filter((h, i, arr) => arr.indexOf(h) === i)
        .join(", ") || "*",
    address: lbIngress[0]?.ip ?? lbIngress[0]?.hostname ?? "",
    ports: hasTLS ? "80, 443" : "80",
    creationTimestamp: toIso(ing.metadata?.creationTimestamp),
  }
}

export async function listIngresses(
  api: NetworkingV1Api,
  namespace?: string,
  labelSelector?: string,
): Promise<IngressSummary[]> {
  const res = namespace
    ? await api.listNamespacedIngress({ namespace, labelSelector })
    : await api.listIngressForAllNamespaces({ labelSelector })
  return res.items.map(mapIngressSummary)
}

export async function getIngress(
  api: NetworkingV1Api,
  namespace: string,
  name: string,
): Promise<IngressInfo> {
  const ing = await api.readNamespacedIngress({ name, namespace })
  return {
    ...mapIngressSummary(ing),
    tls: (ing.spec?.tls ?? []).map((t) => ({
      secretName: t.secretName ?? "",
      hosts: t.hosts ?? [],
    })),
    rules: (ing.spec?.rules ?? []).map((r) => ({
      host: r.host ?? "*",
      paths: (r.http?.paths ?? []).map((p) => ({
        path: p.path ?? "/",
        pathType: p.pathType ?? "",
        serviceName: p.backend?.service?.name ?? "",
        servicePort:
          p.backend?.service?.port?.number ??
          p.backend?.service?.port?.name ??
          "",
      })),
    })),
    labels: ing.metadata?.labels ?? {},
    annotations: ing.metadata?.annotations ?? {},
  }
}

const DEFAULT_INGRESS_CLASS_ANNOTATION =
  "ingressclass.kubernetes.io/is-default-class"

function mapIngressClass(cls: V1IngressClass): IngressClassInfo {
  const ref = cls.spec?.parameters
  const parameters: IngressClassParametersRef | null = ref
    ? {
        // An empty apiGroup means the core group, which is what the API server
        // reads an unset one as — keep it "" rather than inventing a group.
        apiGroup: ref.apiGroup ?? "",
        kind: ref.kind ?? "",
        name: ref.name ?? "",
        scope: ref.scope ?? "Cluster",
        namespace: ref.namespace ?? "",
      }
    : null
  const annotations = cls.metadata?.annotations ?? {}
  return {
    name: cls.metadata?.name ?? "",
    controller: cls.spec?.controller ?? "",
    parameters,
    isDefault: annotations[DEFAULT_INGRESS_CLASS_ANNOTATION] === "true",
    creationTimestamp: toIso(cls.metadata?.creationTimestamp),
    labels: cls.metadata?.labels ?? {},
    annotations,
  }
}

/** IngressClasses are cluster-scoped, so there is no namespace argument — the
 *  list every Ingress's `spec.ingressClassName` points into. */
export async function listIngressClasses(
  api: NetworkingV1Api,
  labelSelector?: string,
): Promise<IngressClassInfo[]> {
  const res = await api.listIngressClass({ labelSelector })
  return res.items.map(mapIngressClass)
}

export async function createService(
  api: CoreV1Api,
  namespace: string,
  name: string,
  type: string,
  ports: ServicePort[],
  selector: Record<string, string>,
): Promise<ResourceRef> {
  const body = {
    apiVersion: "v1",
    kind: "Service",
    metadata: { name, namespace },
    spec: {
      type,
      selector,
      ports: ports.map((p) => ({
        protocol: p.protocol,
        port: p.port,
        targetPort: p.targetPort,
      })),
    },
  }
  const res = await api.createNamespacedService({ namespace, body })
  return toResourceRef(res)
}

export async function updateService(
  api: CoreV1Api,
  namespace: string,
  name: string,
  type: string,
  ports: ServicePort[],
): Promise<ResourceRef> {
  const body = {
    spec: {
      type,
      ports: ports.map((p) => ({
        protocol: p.protocol,
        port: p.port,
        targetPort: p.targetPort,
      })),
    },
  }
  const res = await api.patchNamespacedService({ name, namespace, body })
  return toResourceRef(res)
}

export async function replaceServiceFromYaml(
  api: CoreV1Api,
  namespace: string,
  name: string,
  yamlStr: string,
): Promise<ResourceRef> {
  const body = yamlLoad(yamlStr) as object
  const res = await api.replaceNamespacedService({ name, namespace, body })
  return toResourceRef(res)
}

function buildIngressSpec(
  ingressClassName: string,
  rules: IngressRuleEntry[],
  tls: IngressTLSEntry[],
) {
  const hostMap = new Map<string, IngressRuleEntry[]>()
  for (const r of rules) {
    const host = r.host || "*"
    if (!hostMap.has(host)) hostMap.set(host, [])
    hostMap.get(host)!.push(r)
  }
  const k8sRules = Array.from(hostMap.entries()).map(([host, paths]) => ({
    host: host === "*" ? undefined : host,
    http: {
      paths: paths.map((p) => ({
        path: p.path || "/",
        pathType: p.pathType || "Prefix",
        backend: {
          service: {
            name: p.serviceName,
            port: {
              number:
                typeof p.servicePort === "number"
                  ? p.servicePort
                  : parseInt(String(p.servicePort), 10) || 80,
            },
          },
        },
      })),
    },
  }))
  return {
    ...(ingressClassName ? { ingressClassName } : {}),
    rules: k8sRules,
    ...(tls.length > 0
      ? {
          tls: tls.map((t) => ({
            hosts: t.hosts,
            secretName: t.secretName,
          })),
        }
      : {}),
  }
}

export async function createIngress(
  api: NetworkingV1Api,
  namespace: string,
  name: string,
  ingressClassName: string,
  rules: IngressRuleEntry[],
  tls: IngressTLSEntry[],
): Promise<ResourceRef> {
  const body = {
    apiVersion: "networking.k8s.io/v1",
    kind: "Ingress",
    metadata: { name, namespace },
    spec: buildIngressSpec(ingressClassName, rules, tls),
  }
  const res = await api.createNamespacedIngress({ namespace, body })
  return toResourceRef(res)
}

export async function updateIngress(
  api: NetworkingV1Api,
  namespace: string,
  name: string,
  ingressClassName: string,
  rules: IngressRuleEntry[],
  tls: IngressTLSEntry[],
): Promise<ResourceRef> {
  const body = {
    spec: buildIngressSpec(ingressClassName, rules, tls),
  }
  const res = await api.patchNamespacedIngress({ name, namespace, body })
  return toResourceRef(res)
}

export async function replaceIngressFromYaml(
  api: NetworkingV1Api,
  namespace: string,
  name: string,
  yamlStr: string,
): Promise<ResourceRef> {
  const body = yamlLoad(yamlStr) as object
  const res = await api.replaceNamespacedIngress({ name, namespace, body })
  return toResourceRef(res)
}

function mapEndpointAddresses(
  addresses: V1EndpointAddress[],
): EndpointAddress[] {
  return addresses.map((addr) => ({
    ip: addr.ip,
    targetPodName: addr.targetRef?.name ?? null,
    targetPodNamespace: addr.targetRef?.namespace ?? null,
  }))
}

function mapEndpointSummary(ep: V1Endpoints): EndpointSummary {
  const subsets = ep.subsets ?? []
  const allPorts = subsets.flatMap((s) =>
    (s.ports ?? []).map(
      (p) => `${p.name ? p.name + ":" : ""}${p.port}/${p.protocol ?? "TCP"}`,
    ),
  )
  return {
    name: ep.metadata?.name ?? "",
    namespace: ep.metadata?.namespace ?? "",
    readyAddressCount: subsets.reduce(
      (n, s) => n + (s.addresses ?? []).length,
      0,
    ),
    notReadyAddressCount: subsets.reduce(
      (n, s) => n + (s.notReadyAddresses ?? []).length,
      0,
    ),
    ports: [...new Set(allPorts)].join(", "),
    creationTimestamp: toIso(ep.metadata?.creationTimestamp),
  }
}

export async function listEndpoints(
  api: CoreV1Api,
  namespace?: string,
  labelSelector?: string,
): Promise<EndpointSummary[]> {
  const res = namespace
    ? await api.listNamespacedEndpoints({ namespace, labelSelector })
    : await api.listEndpointsForAllNamespaces({ labelSelector })
  return res.items.map(mapEndpointSummary)
}

export async function getEndpoint(
  api: CoreV1Api,
  namespace: string,
  name: string,
): Promise<EndpointInfo> {
  const ep = await api.readNamespacedEndpoints({ name, namespace })
  return {
    ...mapEndpointSummary(ep),
    labels: ep.metadata?.labels ?? {},
    annotations: ep.metadata?.annotations ?? {},
    subsets: (ep.subsets ?? []).map((subset) => ({
      readyAddresses: mapEndpointAddresses(subset.addresses ?? []),
      notReadyAddresses: mapEndpointAddresses(subset.notReadyAddresses ?? []),
      ports: (subset.ports ?? []).map((p) => ({
        name: p.name ?? "",
        port: p.port,
        protocol: p.protocol ?? "TCP",
      })),
    })),
  }
}

/** The API tells consumers to read an unset `ready` as true, so an endpoint
 *  only counts as not-ready when the publisher said so explicitly. */
function isSliceEndpointReady(ready: boolean | null | undefined): boolean {
  return ready !== false
}

function mapEndpointSlicePorts(
  slice: V1EndpointSlice,
): EndpointSlicePortInfo[] {
  return (slice.ports ?? []).map((p) => ({
    name: p.name ?? "",
    port: p.port ?? null,
    protocol: p.protocol ?? "TCP",
    appProtocol: p.appProtocol ?? null,
  }))
}

function mapEndpointSliceSummary(slice: V1EndpointSlice): EndpointSliceSummary {
  const endpoints = slice.endpoints ?? []
  const ports = mapEndpointSlicePorts(slice).map(
    (p) =>
      `${p.name ? p.name + ":" : ""}${p.port === null ? "*" : p.port}/${p.protocol}`,
  )
  return {
    name: slice.metadata?.name ?? "",
    namespace: slice.metadata?.namespace ?? "",
    serviceName: slice.metadata?.labels?.["kubernetes.io/service-name"] ?? "",
    addressType: slice.addressType,
    endpointCount: endpoints.length,
    readyCount: endpoints.filter((e) =>
      isSliceEndpointReady(e.conditions?.ready),
    ).length,
    ports: [...new Set(ports)].join(", "),
    creationTimestamp: toIso(slice.metadata?.creationTimestamp),
  }
}

export async function listEndpointSlices(
  api: DiscoveryV1Api,
  namespace?: string,
  labelSelector?: string,
): Promise<EndpointSliceSummary[]> {
  const res = namespace
    ? await api.listNamespacedEndpointSlice({ namespace, labelSelector })
    : await api.listEndpointSliceForAllNamespaces({ labelSelector })
  return res.items.map(mapEndpointSliceSummary)
}

export async function getEndpointSlice(
  api: DiscoveryV1Api,
  namespace: string,
  name: string,
): Promise<EndpointSliceInfo> {
  const slice = await api.readNamespacedEndpointSlice({ name, namespace })
  const endpoints: EndpointSliceEndpoint[] = (slice.endpoints ?? []).map(
    (e) => ({
      addresses: e.addresses ?? [],
      ready: e.conditions?.ready ?? null,
      serving: e.conditions?.serving ?? null,
      terminating: e.conditions?.terminating ?? null,
      hostname: e.hostname ?? null,
      nodeName: e.nodeName ?? null,
      zone: e.zone ?? null,
      targetKind: e.targetRef?.kind ?? null,
      targetName: e.targetRef?.name ?? null,
      targetNamespace: e.targetRef?.namespace ?? null,
    }),
  )
  return {
    ...mapEndpointSliceSummary(slice),
    labels: slice.metadata?.labels ?? {},
    annotations: slice.metadata?.annotations ?? {},
    endpoints,
    endpointPorts: mapEndpointSlicePorts(slice),
  }
}

function labelsToString(labels: Record<string, string> | undefined): string {
  if (!labels || Object.keys(labels).length === 0) return "All pods"
  return Object.entries(labels)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ")
}

function mapNetworkPolicySummary(np: V1NetworkPolicy): NetworkPolicySummary {
  return {
    name: np.metadata?.name ?? "",
    namespace: np.metadata?.namespace ?? "",
    podSelector: labelsToString(np.spec?.podSelector?.matchLabels),
    policyTypes: np.spec?.policyTypes ?? [],
    ingressRuleCount: (np.spec?.ingress ?? []).length,
    egressRuleCount: (np.spec?.egress ?? []).length,
    creationTimestamp: toIso(np.metadata?.creationTimestamp),
  }
}

/** Ingress rules name their peers with `_from`, egress with `to`; everything
 *  else about the two is identical. */
function mapNetworkPolicyRule(
  peers: V1NetworkPolicyPeer[],
  ports: V1NetworkPolicyPort[],
): NetworkPolicyRule {
  return {
    peers: peers.map((peer) => ({
      ipBlock: peer.ipBlock
        ? { cidr: peer.ipBlock.cidr, except: peer.ipBlock.except ?? [] }
        : undefined,
      namespaceSelector: peer.namespaceSelector?.matchLabels ?? undefined,
      podSelector: peer.podSelector?.matchLabels ?? undefined,
    })),
    ports: ports.map((p) => ({
      protocol: p.protocol ?? "TCP",
      port: p.port !== undefined ? String(p.port) : undefined,
    })),
  }
}

export async function listNetworkPolicies(
  api: NetworkingV1Api,
  namespace?: string,
  labelSelector?: string,
): Promise<NetworkPolicySummary[]> {
  const res = namespace
    ? await api.listNamespacedNetworkPolicy({ namespace, labelSelector })
    : await api.listNetworkPolicyForAllNamespaces({ labelSelector })
  return res.items.map(mapNetworkPolicySummary)
}

export async function getNetworkPolicy(
  api: NetworkingV1Api,
  namespace: string,
  name: string,
): Promise<NetworkPolicyInfo> {
  const np = await api.readNamespacedNetworkPolicy({ name, namespace })
  return {
    ...mapNetworkPolicySummary(np),
    labels: np.metadata?.labels ?? {},
    annotations: np.metadata?.annotations ?? {},
    ingressRules: (np.spec?.ingress ?? []).map((rule) =>
      mapNetworkPolicyRule(rule._from ?? [], rule.ports ?? []),
    ),
    egressRules: (np.spec?.egress ?? []).map((rule) =>
      mapNetworkPolicyRule(rule.to ?? [], rule.ports ?? []),
    ),
  }
}

// ---------------------------------------------------------------------------
// Connection trace
// ---------------------------------------------------------------------------

/** Clients the trace reads through; `ApiClients` satisfies this. */
export interface TraceClients {
  coreV1: CoreV1Api
  discoveryV1: DiscoveryV1Api
  networkingV1: NetworkingV1Api
}

/** Pods read per namespace. Near misses need pods the selector does *not*
 *  pick, so this is a plain namespace list rather than a selector query. */
const TRACE_POD_LIMIT = 500

function toTraceService(svc: V1Service): TraceServiceInput {
  return {
    name: svc.metadata?.name ?? "",
    type: svc.spec?.type ?? "ClusterIP",
    externalName: svc.spec?.externalName,
    selector: svc.spec?.selector ?? {},
    ports: (svc.spec?.ports ?? []).map((p) => ({
      name: p.name,
      port: p.port,
      protocol: p.protocol ?? "TCP",
      targetPort: p.targetPort,
    })),
  }
}

function toTracePod(pod: V1Pod): TracePodInput {
  return {
    name: pod.metadata?.name ?? "",
    labels: pod.metadata?.labels ?? {},
    ready: (pod.status?.conditions ?? []).some(
      (c) => c.type === "Ready" && c.status === "True",
    ),
    terminating: Boolean(pod.metadata?.deletionTimestamp),
    phase: pod.status?.phase ?? "",
    containerPorts: (pod.spec?.containers ?? []).flatMap((c) =>
      (c.ports ?? []).map((p) => ({
        name: p.name,
        containerPort: p.containerPort,
      })),
    ),
  }
}

function toTraceSlice(slice: V1EndpointSlice): TraceSliceInput {
  return {
    serviceName: slice.metadata?.labels?.["kubernetes.io/service-name"] ?? "",
    endpoints: (slice.endpoints ?? []).flatMap((e) =>
      e.addresses.map((address) => ({
        podName: e.targetRef?.kind === "Pod" ? e.targetRef.name : undefined,
        address,
        // An unset `ready` means ready, per the EndpointSlice API.
        ready: e.conditions?.ready !== false,
      })),
    ),
  }
}

/** A backend whose Service could not be judged, for a reason given. */
function untracedBackend(
  route: string,
  service: string,
  port: string,
  status: TraceStatus,
  message: string,
): TraceBackend {
  return {
    route,
    service,
    port,
    targetPort: null,
    selector: {},
    status,
    checks: [{ status, message }],
    pods: [],
    nearMisses: [],
  }
}

async function tlsSecretCheck(
  coreV1: CoreV1Api,
  namespace: string,
  secretName: string,
): Promise<TraceCheck> {
  const found = await coreV1.listNamespacedSecret({
    namespace,
    fieldSelector: `metadata.name=${secretName}`,
  })
  const secret = found.items[0]
  if (!secret) {
    return {
      status: "fail",
      message: `TLS secret "${secretName}" does not exist`,
    }
  }
  if (secret.type !== "kubernetes.io/tls") {
    return {
      status: "warn",
      message: `TLS secret "${secretName}" is type ${secret.type ?? "Opaque"}, not kubernetes.io/tls`,
    }
  }
  return { status: "ok", message: `TLS secret "${secretName}"` }
}

/**
 * Traces an Ingress or a Service down to its pods: every Service backend, the
 * port it names, the pods its selector picks (or nearly picks), and whether
 * those pods made it into the EndpointSlices. A failed read is recorded in
 * `errors` and costs only the checks that needed it.
 */
export async function traceConnection(
  clients: TraceClients,
  kind: "Ingress" | "Service",
  namespace: string,
  name: string,
): Promise<ConnectionTrace> {
  const errors: string[] = []
  const attempt = async <T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<T | null> => {
    try {
      return await fn()
    } catch (err) {
      errors.push(
        `${label}: ${err instanceof Error ? err.message : String(err)}`,
      )
      return null
    }
  }

  const [services, podList, sliceList] = await Promise.all([
    attempt("services", () =>
      clients.coreV1.listNamespacedService({ namespace }),
    ),
    attempt("pods", () =>
      clients.coreV1.listNamespacedPod({ namespace, limit: TRACE_POD_LIMIT }),
    ),
    attempt("endpoint slices", () =>
      clients.discoveryV1.listNamespacedEndpointSlice({ namespace }),
    ),
  ])
  const serviceByName = new Map(
    (services?.items ?? []).map((s) => [s.metadata?.name ?? "", s]),
  )
  const pods = (podList?.items ?? []).map(toTracePod)
  const podsTruncated = Boolean(podList?.metadata?._continue)
  const slices = sliceList ? sliceList.items.map(toTraceSlice) : null

  const backendFor = (
    route: string,
    serviceName: string,
    port: number | string,
  ): TraceBackend => {
    // Without the Service list, "missing" is unknowable; say that instead.
    if (!services) {
      return untracedBackend(
        route,
        serviceName,
        String(port),
        "warn",
        "Services could not be read",
      )
    }
    const svc = serviceByName.get(serviceName)
    return traceBackend({
      route,
      serviceName,
      port,
      service: svc ? toTraceService(svc) : null,
      pods,
      slices,
      podsTruncated,
    })
  }

  const checks: TraceCheck[] = []
  const backends: TraceBackend[] = []

  if (kind === "Service") {
    const svc = serviceByName.get(name)
    const ports = svc?.spec?.ports ?? []
    if (!services) {
      // Nothing to trace; the error says why.
    } else if (!svc) {
      backends.push(
        untracedBackend(
          "service",
          name,
          "",
          "fail",
          `Service "${name}" does not exist`,
        ),
      )
    } else if (svc.spec?.type === "ExternalName") {
      backends.push(backendFor("service", name, ports[0]?.port ?? 0))
    } else if (ports.length === 0) {
      backends.push(
        untracedBackend(
          "service",
          name,
          "",
          "fail",
          "Service declares no ports",
        ),
      )
    } else {
      for (const p of ports) {
        backends.push(
          backendFor(
            `port ${p.port}/${p.protocol ?? "TCP"}${p.name ? ` (${p.name})` : ""}`,
            name,
            p.port,
          ),
        )
      }
    }
  } else {
    const ingress = await attempt("ingress", () =>
      clients.networkingV1.readNamespacedIngress({ name, namespace }),
    )
    if (ingress) {
      const classes = await attempt("ingress classes", () =>
        clients.networkingV1.listIngressClass(),
      )
      checks.push(
        ...ingressClassChecks({
          className: ingress.spec?.ingressClassName ?? "",
          legacyClass:
            ingress.metadata?.annotations?.["kubernetes.io/ingress.class"] ??
            "",
          classes: classes
            ? classes.items.map((c) => ({
                name: c.metadata?.name ?? "",
                isDefault:
                  c.metadata?.annotations?.[
                    DEFAULT_INGRESS_CLASS_ANNOTATION
                  ] === "true",
                controller: c.spec?.controller ?? "",
              }))
            : null,
        }),
      )

      const lb = ingress.status?.loadBalancer?.ingress ?? []
      checks.push(
        lb.length > 0
          ? {
              status: "ok",
              message: `Address ${lb.map((i) => i.ip || i.hostname).join(", ")}`,
            }
          : {
              status: "warn",
              message:
                "No address yet — the controller has not admitted it, or is still provisioning",
            },
      )

      for (const tls of ingress.spec?.tls ?? []) {
        const secretName = tls.secretName
        if (!secretName) continue
        const result = await attempt(`TLS secret ${secretName}`, () =>
          tlsSecretCheck(clients.coreV1, namespace, secretName),
        )
        if (result) checks.push(result)
      }

      const fallback = ingress.spec?.defaultBackend
      if (fallback?.service) {
        backends.push(
          backendFor(
            "default backend",
            fallback.service.name,
            fallback.service.port?.number ?? fallback.service.port?.name ?? "",
          ),
        )
      } else if (fallback?.resource) {
        checks.push({
          status: "warn",
          message: `Default backend is a ${fallback.resource.kind} resource — not traced`,
        })
      }
      for (const rule of ingress.spec?.rules ?? []) {
        for (const path of rule.http?.paths ?? []) {
          const route = `${rule.host || "*"}${path.path ?? "/"}`
          const svc = path.backend.service
          if (svc) {
            backends.push(
              backendFor(
                route,
                svc.name,
                svc.port?.number ?? svc.port?.name ?? "",
              ),
            )
          } else if (path.backend.resource) {
            checks.push({
              status: "warn",
              message: `${route} routes to a ${path.backend.resource.kind} resource — not traced`,
            })
          }
        }
      }
      if (backends.length === 0 && !fallback) {
        checks.push({
          status: "fail",
          message: "No rules and no default backend — routes nothing",
        })
      }
    }
  }

  return {
    kind,
    name,
    namespace,
    status: worstStatus([
      ...checks.map((c) => c.status),
      ...backends.map((b) => b.status),
      ...(errors.length > 0 ? (["warn"] as TraceStatus[]) : []),
    ]),
    checks,
    backends,
    errors,
  }
}
