import { describe, expect, test } from "vitest"

import type {
  TraceBackendInput,
  TracePodInput,
  TraceServiceInput,
} from "../../shared/connection-trace"
import {
  findNearMisses,
  ingressClassChecks,
  traceBackend,
} from "../../shared/connection-trace"

// The trace is only useful if each broken link names its reason and a healthy
// chain stays quiet. These pin the reasons.

const service = (over: Partial<TraceServiceInput> = {}): TraceServiceInput => ({
  name: "web",
  type: "ClusterIP",
  selector: { app: "web", tier: "frontend" },
  ports: [{ name: "http", port: 80, protocol: "TCP", targetPort: "http" }],
  ...over,
})

const pod = (over: Partial<TracePodInput> = {}): TracePodInput => ({
  name: "web-1",
  labels: { app: "web", tier: "frontend" },
  ready: true,
  terminating: false,
  phase: "Running",
  containerPorts: [{ name: "http", containerPort: 8080 }],
  ...over,
})

const input = (over: Partial<TraceBackendInput> = {}): TraceBackendInput => ({
  route: "example.com/",
  serviceName: "web",
  port: 80,
  service: service(),
  pods: [pod()],
  slices: [
    {
      serviceName: "web",
      endpoints: [{ podName: "web-1", address: "10.0.0.1", ready: true }],
    },
  ],
  podsTruncated: false,
  ...over,
})

describe("traceBackend", () => {
  test("healthy chain is ok", () => {
    const b = traceBackend(input())
    expect(b.status).toBe("ok")
    expect(b.targetPort).toBe("http")
    expect(b.pods).toHaveLength(1)
    expect(b.pods[0].inEndpoints).toBe(true)
  })

  test("missing service fails", () => {
    const b = traceBackend(input({ service: null }))
    expect(b.status).toBe("fail")
    expect(b.checks[0].message).toMatch(/does not exist/)
  })

  test("ingress port not on service fails and lists the ports it has", () => {
    const b = traceBackend(input({ port: 8080 }))
    expect(b.status).toBe("fail")
    expect(b.checks[0].message).toMatch(/no port 8080.*80 \(http\)/)
  })

  test("ingress port by name resolves", () => {
    expect(traceBackend(input({ port: "http" })).status).toBe("ok")
  })

  test("no matching pod fails with near misses naming the bad key", () => {
    const b = traceBackend(
      input({
        pods: [pod({ labels: { app: "web", tier: "front" } })],
        slices: [{ serviceName: "web", endpoints: [] }],
      }),
    )
    expect(b.status).toBe("fail")
    expect(b.nearMisses).toEqual([
      {
        pod: "web-1",
        mismatches: [{ key: "tier", expected: "frontend", actual: "front" }],
      },
    ])
  })

  test("truncated pod list downgrades no-match to a warning", () => {
    const b = traceBackend(
      input({
        pods: [],
        slices: null,
        podsTruncated: true,
      }),
    )
    expect(b.status).toBe("warn")
  })

  test("named targetPort missing on the pod fails that pod", () => {
    const b = traceBackend(
      input({ pods: [pod({ containerPorts: [{ containerPort: 8080 }] })] }),
    )
    expect(b.pods[0].status).toBe("fail")
    expect(b.pods[0].checks[0].message).toMatch(/named "http"/)
  })

  test("no ready endpoints fails the backend", () => {
    const b = traceBackend(
      input({
        pods: [pod({ ready: false })],
        slices: [
          {
            serviceName: "web",
            endpoints: [
              { podName: "web-1", address: "10.0.0.1", ready: false },
            ],
          },
        ],
      }),
    )
    expect(b.status).toBe("fail")
    expect(b.pods[0].status).toBe("fail")
  })

  test("one not-ready pod does not fail a backend that still serves", () => {
    const b = traceBackend(
      input({
        pods: [pod(), pod({ name: "web-2", ready: false })],
      }),
    )
    expect(b.status).toBe("ok")
    expect(b.pods.map((p) => p.status)).toEqual(["ok", "fail"])
  })

  test("ExternalName skips pods", () => {
    const b = traceBackend(
      input({
        service: service({ type: "ExternalName", externalName: "db.example" }),
      }),
    )
    expect(b.status).toBe("ok")
    expect(b.pods).toHaveLength(0)
  })

  test("selectorless service warns", () => {
    expect(
      traceBackend(input({ service: service({ selector: {} }) })).status,
    ).toBe("warn")
  })
})

describe("findNearMisses", () => {
  test("ignores pods sharing no selector key", () => {
    expect(
      findNearMisses({ app: "web" }, [pod({ labels: { other: "x" } })]),
    ).toEqual([])
  })

  test("reports a missing key as null", () => {
    expect(
      findNearMisses({ app: "web", tier: "frontend" }, [
        pod({ labels: { app: "web" } }),
      ])[0].mismatches,
    ).toEqual([{ key: "tier", expected: "frontend", actual: null }])
  })
})

describe("ingressClassChecks", () => {
  const classes = [
    { name: "nginx", isDefault: true, controller: "k8s.io/ingress-nginx" },
  ]

  test("unknown class fails", () => {
    expect(
      ingressClassChecks({ className: "traefik", legacyClass: "", classes })[0]
        .status,
    ).toBe("fail")
  })

  test("unset class falls to the default", () => {
    expect(
      ingressClassChecks({ className: "", legacyClass: "", classes })[0]
        .message,
    ).toMatch(/default "nginx"/)
  })

  test("unset class with no default fails", () => {
    expect(
      ingressClassChecks({
        className: "",
        legacyClass: "",
        classes: [{ ...classes[0], isDefault: false }],
      })[0].status,
    ).toBe("fail")
  })
})
