/** The groups under each kubeconfig context in the tree, in display order. */
export const CONTEXT_TREE_GROUPS = [
  "Cluster",
  "Workloads",
  "Configuration",
  "Networking",
  "Auth",
  "Storage",
  "Governance",
  "Custom Resources",
] as const
export type ContextTreeGroup = (typeof CONTEXT_TREE_GROUPS)[number]

/** The groups of the AWS section, in display order. */
export const AWS_TREE_GROUPS = ["Network", "IAM"] as const
export type AwsTreeGroup = (typeof AWS_TREE_GROUPS)[number]

/** Where a view sits in the tree. Views without one (Overview, History, Custom
 *  Stream) are top-level items the tree places by hand. */
export type TreePlacement =
  | { section: "context"; group: ContextTreeGroup }
  | { section: "aws"; group: AwsTreeGroup }
  | { section: "alarms" }
  | { section: "helm" }

export interface ResourceTypeInfo {
  /** The view's caption: its view tab, and its tree leaf unless `treeLabel`
   *  says otherwise. */
  label: string
  /** A shorter tree caption, where the tree group already says the rest. */
  treeLabel?: string
  tree?: TreePlacement
  /** The Kubernetes kind the view lists, as the API server spells it, for
   *  cross-reference links. Absent for views that list no single kind. */
  kind?: string
}

const ctx = (group: ContextTreeGroup): TreePlacement => ({
  section: "context",
  group,
})
const aws = (group: AwsTreeGroup): TreePlacement => ({ section: "aws", group })

/**
 * Every view the app can show, in tree order within each group. This is the
 * one list to extend when adding a resource type: the tree, the view tab
 * captions and the kind → view lookup all read it, and `resourceViews` must
 * then map the new type to its component or the build fails.
 */
export const RESOURCE_TYPE_INFO = {
  overview: { label: "Overview" },

  Namespaces: { label: "Namespaces", tree: ctx("Cluster"), kind: "Namespace" },
  Nodes: { label: "Nodes", tree: ctx("Cluster"), kind: "Node" },
  Events: { label: "Events", tree: ctx("Cluster"), kind: "Event" },
  "api-resources": { label: "API Resources", tree: ctx("Cluster") },

  Deployments: {
    label: "Deployments",
    tree: ctx("Workloads"),
    kind: "Deployment",
  },
  ReplicaSets: {
    label: "ReplicaSets",
    tree: ctx("Workloads"),
    kind: "ReplicaSet",
  },
  StatefulSets: {
    label: "StatefulSets",
    tree: ctx("Workloads"),
    kind: "StatefulSet",
  },
  DaemonSets: {
    label: "DaemonSets",
    tree: ctx("Workloads"),
    kind: "DaemonSet",
  },
  Pods: { label: "Pods", tree: ctx("Workloads"), kind: "Pod" },
  HPAs: {
    label: "HPAs",
    tree: ctx("Workloads"),
    kind: "HorizontalPodAutoscaler",
  },
  Jobs: { label: "Jobs", tree: ctx("Workloads"), kind: "Job" },
  CronJobs: { label: "CronJobs", tree: ctx("Workloads"), kind: "CronJob" },

  ConfigMaps: {
    label: "ConfigMaps",
    tree: ctx("Configuration"),
    kind: "ConfigMap",
  },
  Secrets: { label: "Secrets", tree: ctx("Configuration"), kind: "Secret" },

  Services: { label: "Services", tree: ctx("Networking"), kind: "Service" },
  Ingresses: { label: "Ingresses", tree: ctx("Networking"), kind: "Ingress" },
  IngressClasses: {
    label: "IngressClasses",
    tree: ctx("Networking"),
    kind: "IngressClass",
  },
  NetworkPolicies: {
    label: "NetworkPolicies",
    tree: ctx("Networking"),
    kind: "NetworkPolicy",
  },
  Endpoints: { label: "Endpoints", tree: ctx("Networking"), kind: "Endpoints" },
  EndpointSlices: {
    label: "EndpointSlices",
    tree: ctx("Networking"),
    kind: "EndpointSlice",
  },

  ServiceAccounts: {
    label: "ServiceAccounts",
    tree: ctx("Auth"),
    kind: "ServiceAccount",
  },
  Roles: { label: "Roles", tree: ctx("Auth"), kind: "Role" },
  ClusterRoles: {
    label: "ClusterRoles",
    tree: ctx("Auth"),
    kind: "ClusterRole",
  },
  RoleBindings: {
    label: "RoleBindings",
    tree: ctx("Auth"),
    kind: "RoleBinding",
  },
  ClusterRoleBindings: {
    label: "ClusterRoleBindings",
    tree: ctx("Auth"),
    kind: "ClusterRoleBinding",
  },
  "access-review": { label: "Access Review", tree: ctx("Auth") },

  PersistentVolumes: {
    label: "PersistentVolumes",
    tree: ctx("Storage"),
    kind: "PersistentVolume",
  },
  PersistentVolumeClaims: {
    label: "PersistentVolumeClaims",
    tree: ctx("Storage"),
    kind: "PersistentVolumeClaim",
  },
  StorageClasses: {
    label: "StorageClasses",
    tree: ctx("Storage"),
    kind: "StorageClass",
  },
  VolumeSnapshots: {
    label: "VolumeSnapshots",
    tree: ctx("Storage"),
    kind: "VolumeSnapshot",
  },
  VolumeSnapshotClasses: {
    label: "VolumeSnapshotClasses",
    tree: ctx("Storage"),
    kind: "VolumeSnapshotClass",
  },

  ResourceQuotas: {
    label: "ResourceQuotas",
    tree: ctx("Governance"),
    kind: "ResourceQuota",
  },
  LimitRanges: {
    label: "LimitRanges",
    tree: ctx("Governance"),
    kind: "LimitRange",
  },
  PodDisruptionBudgets: {
    label: "PodDisruptionBudgets",
    tree: ctx("Governance"),
    kind: "PodDisruptionBudget",
  },
  PriorityClasses: {
    label: "PriorityClasses",
    tree: ctx("Governance"),
    kind: "PriorityClass",
  },
  ValidatingWebhookConfigurations: {
    label: "Validating Webhooks",
    tree: ctx("Governance"),
    kind: "ValidatingWebhookConfiguration",
  },
  MutatingWebhookConfigurations: {
    label: "Mutating Webhooks",
    tree: ctx("Governance"),
    kind: "MutatingWebhookConfiguration",
  },

  CustomResourceDefinitions: {
    label: "CustomResourceDefinitions",
    treeLabel: "Definitions",
    tree: ctx("Custom Resources"),
    kind: "CustomResourceDefinition",
  },
  "custom-resources": {
    label: "Custom Resources",
    treeLabel: "Browse objects",
    tree: ctx("Custom Resources"),
  },

  "custom-stream": { label: "Custom Stream" },
  history: { label: "History" },

  "alarm-rules": {
    label: "Alarm Rules",
    treeLabel: "Rules",
    tree: { section: "alarms" },
  },
  "alarm-active": { label: "Active Alarms", tree: { section: "alarms" } },

  "aws-vpcs": { label: "VPCs", tree: aws("Network") },
  "aws-subnets": { label: "Subnets", tree: aws("Network") },
  "aws-route-tables": { label: "Route Tables", tree: aws("Network") },
  "aws-nat-gateways": { label: "NAT Gateways", tree: aws("Network") },
  "aws-internet-gateways": { label: "Internet Gateways", tree: aws("Network") },
  "aws-egress-only-gateways": {
    label: "Egress-Only Gateways",
    tree: aws("Network"),
  },
  "aws-transit-gateways": { label: "Transit Gateways", tree: aws("Network") },
  "aws-iam-principals": {
    label: "IAM Principals",
    treeLabel: "Principals",
    tree: aws("IAM"),
  },

  "helm-repositories": {
    label: "Helm Repositories",
    treeLabel: "Repositories",
    tree: { section: "helm" },
  },
  "helm-releases": {
    label: "Helm Releases",
    treeLabel: "Releases",
    tree: { section: "helm" },
  },
} satisfies Record<string, ResourceTypeInfo>

export type ResourceType = keyof typeof RESOURCE_TYPE_INFO

const INFO: Record<ResourceType, ResourceTypeInfo> = RESOURCE_TYPE_INFO

export const RESOURCE_TYPES = Object.keys(INFO) as ResourceType[]

export function isResourceType(value: string): value is ResourceType {
  return Object.prototype.hasOwnProperty.call(INFO, value)
}

export function resourceTypeLabel(type: ResourceType): string {
  return INFO[type].label
}

export function resourceTypeTreeLabel(type: ResourceType): string {
  return INFO[type].treeLabel ?? INFO[type].label
}

/** The types in one tree section (and group, where the section has them), in
 *  tree order. */
export function resourceTypesIn(
  section: TreePlacement["section"],
  group?: string,
): ResourceType[] {
  return RESOURCE_TYPES.filter((type) => {
    const tree = INFO[type].tree
    if (tree?.section !== section) return false
    return group === undefined || ("group" in tree && tree.group === group)
  })
}

/**
 * The view that lists a given Kubernetes kind. Keyed by the kind as the API
 * server spells it (not by the `resourceGvk` table's shorter aliases), since
 * these lookups start from an ownerReference or a spec field. Kinds with no
 * view of their own are absent, and a link to one renders as plain text.
 */
const RESOURCE_TYPE_BY_KIND: ReadonlyMap<string, ResourceType> = new Map(
  RESOURCE_TYPES.flatMap((type) => {
    const kind = INFO[type].kind
    return kind ? [[kind, type] as const] : []
  }),
)

export function resourceTypeForKind(kind: string): ResourceType | null {
  return RESOURCE_TYPE_BY_KIND.get(kind) ?? null
}
