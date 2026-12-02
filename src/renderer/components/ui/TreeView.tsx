import { Cable, ChevronDown, ChevronRight } from "lucide-react"
import { useEffect, useState } from "react"
import * as Collapsible from "@radix-ui/react-collapsible"

import { cn } from "../../lib/utils"
import { SsmTunnelDialog } from "../../src/components/SsmTunnelDialog"
import { K8sContext } from "../../src/types/k8s"
import type { ResourceType } from "../../src/types/resource"
import { useAppStore } from "../../store/app.store"

const groups: { label: string; items: ResourceType[] }[] = [
  {
    label: "Cluster",
    items: ["Namespaces", "Nodes", "Events", "api-resources"],
  },
  {
    label: "Workloads",
    items: [
      "Deployments",
      "ReplicaSets",
      "StatefulSets",
      "DaemonSets",
      "Pods",
      "HPAs",
      "Jobs",
      "CronJobs",
    ],
  },
  { label: "Configuration", items: ["ConfigMaps", "Secrets"] },
  {
    label: "Networking",
    items: [
      "Services",
      "Ingresses",
      "IngressClasses",
      "NetworkPolicies",
      "Endpoints",
      "EndpointSlices",
    ],
  },
  {
    label: "Auth",
    items: [
      "ServiceAccounts",
      "Roles",
      "ClusterRoles",
      "RoleBindings",
      "ClusterRoleBindings",
      "access-review",
    ],
  },
  {
    label: "Storage",
    items: [
      "PersistentVolumes",
      "PersistentVolumeClaims",
      "StorageClasses",
      "VolumeSnapshots",
      "VolumeSnapshotClasses",
    ],
  },
  {
    label: "Governance",
    items: [
      "ResourceQuotas",
      "LimitRanges",
      "PodDisruptionBudgets",
      "PriorityClasses",
      "ValidatingWebhookConfigurations",
      "MutatingWebhookConfigurations",
    ],
  },
  {
    label: "Custom Resources",
    items: ["CustomResourceDefinitions", "custom-resources"],
  },
]

/** Tree labels for the leaves whose ResourceType name isn't presentable. */
const itemLabels: Partial<Record<ResourceType, string>> = {
  "api-resources": "API Resources",
  ValidatingWebhookConfigurations: "Validating Webhooks",
  MutatingWebhookConfigurations: "Mutating Webhooks",
  "access-review": "Access Review",
  CustomResourceDefinitions: "Definitions",
  "custom-resources": "Browse objects",
}

/** The global AWS section, read from the last awsinv scan. */
const awsGroups: {
  label: string
  items: { label: string; type: ResourceType }[]
}[] = [
  {
    label: "Network",
    items: [
      { label: "VPCs", type: "aws-vpcs" },
      { label: "Subnets", type: "aws-subnets" },
      { label: "Route Tables", type: "aws-route-tables" },
      { label: "NAT Gateways", type: "aws-nat-gateways" },
      { label: "Internet Gateways", type: "aws-internet-gateways" },
      { label: "Egress-Only Gateways", type: "aws-egress-only-gateways" },
      { label: "Transit Gateways", type: "aws-transit-gateways" },
    ],
  },
  {
    label: "IAM",
    items: [{ label: "Principals", type: "aws-iam-principals" }],
  },
]

const clusterTypeBadgeClass: Record<string, string> = {
  EKS: "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300",
  AKS: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
  Local: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
}

export function TreeView(): JSX.Element {
  const [contexts, setContexts] = useState<K8sContext[]>([])
  const [openContexts, setOpenContexts] = useState<Record<string, boolean>>({})
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const [helmOpen, setHelmOpen] = useState(true)
  const [alarmsOpen, setAlarmsOpen] = useState(true)
  const [awsOpen, setAwsOpen] = useState(true)
  const [awsGroupsOpen, setAwsGroupsOpen] = useState<Record<string, boolean>>(
    () => Object.fromEntries(awsGroups.map((g) => [g.label, true])),
  )

  const selectedResourceType = useAppStore((s) => s.selectedResourceType)
  const selectedContext = useAppStore((s) => s.selectedContext)
  const setSelectedResourceType = useAppStore((s) => s.setSelectedResourceType)
  const setSelectedContext = useAppStore((s) => s.setSelectedContext)
  const cleanupContextStates = useAppStore((s) => s.cleanupContextStates)
  const openViewTab = useAppStore((s) => s.openViewTab)
  const contextAliases = useAppStore((s) => s.contextAliases)
  const [ssmContext, setSsmContext] = useState<string | null>(null)
  const [ssmConfigured, setSsmConfigured] = useState<Set<string>>(new Set())

  useEffect(() => {
    window.api.ssm
      .listTunnels()
      .then((names) => setSsmConfigured(new Set(names)))
      .catch(() => {})
  }, [])

  useEffect(() => {
    window.api.k8s
      .listContexts()
      .then((data) => {
        setContexts(data)
        cleanupContextStates(data.map((c) => c.name))
        // Open all contexts by default
        const ctxOpen: Record<string, boolean> = {}
        data.forEach((c) => {
          ctxOpen[c.name] = true
        })
        setOpenContexts(ctxOpen)
        // Open all groups by default
        const grpOpen: Record<string, boolean> = {}
        data.forEach((c) => {
          groups.forEach((g) => {
            grpOpen[`${c.name}::${g.label}`] = true
          })
        })
        setOpenGroups(grpOpen)
      })
      .catch(() => {})
  }, [])

  function toggleContext(name: string) {
    setOpenContexts((prev) => ({ ...prev, [name]: !prev[name] }))
  }

  function toggleGroup(key: string) {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  function selectLeaf(
    contextName: string,
    resourceType: ResourceType,
    e?: React.MouseEvent,
  ) {
    // Ctrl/Cmd-click or middle-click opens the view in a new tab.
    if (e && (e.ctrlKey || e.metaKey || e.button === 1)) {
      openViewTab({ context: contextName, resourceType })
      return
    }
    setSelectedContext(contextName)
    setSelectedResourceType(resourceType)
  }

  return (
    <div className="py-2">
      {/* Overview — top-level item */}
      <div
        className={cn(
          "cursor-pointer py-1.5 px-3 text-xs font-bold hover:bg-accent",
          selectedResourceType === "overview" && "bg-accent font-medium",
        )}
        onClick={() => {
          setSelectedContext(null)
          setSelectedResourceType("overview")
        }}
      >
        Overview
      </div>

      {contexts.map((ctx) => (
        <Collapsible.Root
          key={ctx.name}
          open={openContexts[ctx.name]}
          onOpenChange={() => toggleContext(ctx.name)}
        >
          <div className="group flex items-center hover:bg-accent">
            <Collapsible.Trigger asChild>
              <button className="flex min-w-0 flex-1 items-center gap-1 py-1.5 pl-3 text-xs font-bold">
                {openContexts[ctx.name] ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                )}
                <span
                  className="flex-1 truncate text-left font-mono"
                  title={contextAliases[ctx.name] ? ctx.name : undefined}
                >
                  {contextAliases[ctx.name] ?? ctx.name}
                </span>
                <span
                  className={cn(
                    "ml-1 shrink-0 rounded px-1 py-0.5 text-[10px] font-medium",
                    clusterTypeBadgeClass[ctx.clusterType] ??
                      clusterTypeBadgeClass.Local,
                  )}
                >
                  {ctx.clusterType}
                </span>
              </button>
            </Collapsible.Trigger>
            {ctx.clusterType === "EKS" ? (
              <button
                type="button"
                className={cn(
                  "mx-1 shrink-0 rounded p-0.5 hover:bg-background",
                  ssmConfigured.has(ctx.name)
                    ? "text-orange-600 dark:text-orange-400"
                    : "text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100",
                )}
                title={
                  ssmConfigured.has(ctx.name)
                    ? "SSM tunnel configured — edit"
                    : "Set up SSM tunnel"
                }
                aria-label={`SSM tunnel for ${ctx.name}`}
                onClick={() => setSsmContext(ctx.name)}
              >
                <Cable className="h-3.5 w-3.5" />
              </button>
            ) : (
              <span className="w-3" />
            )}
          </div>
          <Collapsible.Content>
            {groups.map((group) => {
              const groupKey = `${ctx.name}::${group.label}`
              return (
                <Collapsible.Root
                  key={groupKey}
                  open={openGroups[groupKey]}
                  onOpenChange={() => toggleGroup(groupKey)}
                >
                  <Collapsible.Trigger asChild>
                    <button className="flex w-full items-center gap-1 pl-6 pr-3 py-1.5 text-sm font-semibold hover:bg-accent">
                      {openGroups[groupKey] ? (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0" />
                      )}
                      {group.label}
                    </button>
                  </Collapsible.Trigger>
                  <Collapsible.Content>
                    {group.items.map((item) => (
                      <div
                        key={item}
                        className={cn(
                          "cursor-pointer py-1.5 pl-12 pr-3 text-sm hover:bg-accent",
                          selectedContext === ctx.name &&
                            selectedResourceType === item &&
                            "bg-accent font-medium",
                        )}
                        onClick={(e) => selectLeaf(ctx.name, item, e)}
                        onAuxClick={(e) => {
                          if (e.button === 1) selectLeaf(ctx.name, item, e)
                        }}
                      >
                        {itemLabels[item] ?? item}
                      </div>
                    ))}
                  </Collapsible.Content>
                </Collapsible.Root>
              )
            })}
            {ctx.clusterType === "EKS" &&
              (() => {
                // Collapsed by default: absent from `openGroups` reads closed.
                const awsKey = `${ctx.name}::AWS`
                return (
                  <Collapsible.Root
                    open={openGroups[awsKey] ?? false}
                    onOpenChange={() => toggleGroup(awsKey)}
                  >
                    <Collapsible.Trigger asChild>
                      <button className="flex w-full items-center gap-1 pl-6 pr-3 py-1.5 text-sm font-semibold hover:bg-accent">
                        {openGroups[awsKey] ? (
                          <ChevronDown className="h-4 w-4 shrink-0" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0" />
                        )}
                        AWS
                      </button>
                    </Collapsible.Trigger>
                    <Collapsible.Content>
                      {awsGroups
                        .flatMap((g) => g.items)
                        .map(({ label, type }) => (
                          <div
                            key={type}
                            className={cn(
                              "cursor-pointer py-1.5 pl-12 pr-3 text-sm hover:bg-accent",
                              selectedContext === ctx.name &&
                                selectedResourceType === type &&
                                "bg-accent font-medium",
                            )}
                            onClick={(e) => selectLeaf(ctx.name, type, e)}
                            onAuxClick={(e) => {
                              if (e.button === 1) selectLeaf(ctx.name, type, e)
                            }}
                          >
                            {type === "aws-iam-principals"
                              ? "IAM Principals"
                              : label}
                          </div>
                        ))}
                    </Collapsible.Content>
                  </Collapsible.Root>
                )
              })()}
          </Collapsible.Content>
        </Collapsible.Root>
      ))}

      {/* Custom Stream — top-level item */}
      <div
        className={cn(
          "cursor-pointer py-1.5 px-3 text-xs font-bold hover:bg-accent",
          selectedResourceType === "custom-stream" && "bg-accent font-medium",
        )}
        onClick={() => {
          setSelectedContext(null)
          setSelectedResourceType("custom-stream")
        }}
      >
        Custom Stream
      </div>

      {/* History — top-level item */}
      <div
        className={cn(
          "cursor-pointer py-1.5 px-3 text-xs font-bold hover:bg-accent",
          selectedResourceType === "history" && "bg-accent font-medium",
        )}
        onClick={() => {
          setSelectedContext(null)
          setSelectedResourceType("history")
        }}
      >
        History
      </div>

      {/* Alarms — collapsible section */}
      <Collapsible.Root open={alarmsOpen} onOpenChange={setAlarmsOpen}>
        <Collapsible.Trigger asChild>
          <button className="flex w-full items-center gap-1 px-3 py-1.5 text-xs font-bold hover:bg-accent">
            {alarmsOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            )}
            Alarms
          </button>
        </Collapsible.Trigger>
        <Collapsible.Content>
          {(
            [
              { label: "Rules", type: "alarm-rules" },
              { label: "Active Alarms", type: "alarm-active" },
            ] as const
          ).map(({ label, type }) => (
            <div
              key={type}
              className={cn(
                "cursor-pointer py-1.5 pl-8 pr-3 text-sm hover:bg-accent",
                selectedResourceType === type && "bg-accent font-medium",
              )}
              onClick={() => {
                setSelectedContext(null)
                setSelectedResourceType(type)
              }}
            >
              {label}
            </div>
          ))}
        </Collapsible.Content>
      </Collapsible.Root>

      {/* AWS — collapsible section, global (not scoped to a context) */}
      <Collapsible.Root open={awsOpen} onOpenChange={setAwsOpen}>
        <Collapsible.Trigger asChild>
          <button className="flex w-full items-center gap-1 px-3 py-1.5 text-xs font-bold hover:bg-accent">
            {awsOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            )}
            AWS
          </button>
        </Collapsible.Trigger>
        <Collapsible.Content>
          {awsGroups.map((group) => (
            <Collapsible.Root
              key={group.label}
              open={awsGroupsOpen[group.label]}
              onOpenChange={() =>
                setAwsGroupsOpen((prev) => ({
                  ...prev,
                  [group.label]: !prev[group.label],
                }))
              }
            >
              <Collapsible.Trigger asChild>
                <button className="flex w-full items-center gap-1 pl-6 pr-3 py-1.5 text-sm font-semibold hover:bg-accent">
                  {awsGroupsOpen[group.label] ? (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0" />
                  )}
                  {group.label}
                </button>
              </Collapsible.Trigger>
              <Collapsible.Content>
                {group.items.map(({ label, type }) => (
                  <div
                    key={type}
                    className={cn(
                      "cursor-pointer py-1.5 pl-12 pr-3 text-sm hover:bg-accent",
                      // Scoped EKS views reuse these types under a context.
                      selectedContext === null &&
                        selectedResourceType === type &&
                        "bg-accent font-medium",
                    )}
                    onClick={() => {
                      setSelectedContext(null)
                      setSelectedResourceType(type)
                    }}
                  >
                    {label}
                  </div>
                ))}
              </Collapsible.Content>
            </Collapsible.Root>
          ))}
        </Collapsible.Content>
      </Collapsible.Root>

      {/* Helm — collapsible section */}
      <Collapsible.Root open={helmOpen} onOpenChange={setHelmOpen}>
        <Collapsible.Trigger asChild>
          <button className="flex w-full items-center gap-1 px-3 py-1.5 text-xs font-bold hover:bg-accent">
            {helmOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            )}
            Helm
          </button>
        </Collapsible.Trigger>
        <Collapsible.Content>
          {(
            [
              { label: "Repositories", type: "helm-repositories" },
              { label: "Releases", type: "helm-releases" },
            ] as const
          ).map(({ label, type }) => (
            <div
              key={type}
              className={cn(
                "cursor-pointer py-1.5 pl-8 pr-3 text-sm hover:bg-accent",
                selectedResourceType === type && "bg-accent font-medium",
              )}
              onClick={() => {
                setSelectedContext(null)
                setSelectedResourceType(type)
              }}
            >
              {label}
            </div>
          ))}
        </Collapsible.Content>
      </Collapsible.Root>

      <SsmTunnelDialog
        contextName={ssmContext}
        displayName={
          ssmContext ? (contextAliases[ssmContext] ?? ssmContext) : undefined
        }
        onOpenChange={(open) => {
          if (!open) setSsmContext(null)
        }}
        onChanged={(name, configured) =>
          setSsmConfigured((prev) => {
            const next = new Set(prev)
            if (configured) next.add(name)
            else next.delete(name)
            return next
          })
        }
      />
    </div>
  )
}
