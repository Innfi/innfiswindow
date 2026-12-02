// SSM port-forward tunnels to private EKS API endpoints. Shared by main and
// renderer; plain data only.

/** What the user saved for one context. Stored in main, keyed by context. */
export interface SsmTunnelConfig {
  contextName: string
  /** EC2 instance (bastion) with the SSM agent, in the cluster's VPC. */
  targetInstanceId: string
  region: string
  /** AWS CLI profile; empty uses the CLI's default resolution. */
  profile: string
  /** 0 picks a free port when the tunnel starts. */
  localPort: number
}

/** Values read from the kubeconfig, used to prefill and explain the form. */
export interface SsmContextDefaults {
  contextName: string
  /** Host of the kubeconfig `server` URL — the tunnel's remote host. */
  endpointHost: string | null
  endpointPort: number
  region: string | null
  accountId: string | null
  /** From the exec plugin's `AWS_PROFILE` env or `--profile` arg. */
  profile: string | null
}

export interface SsmTunnelSetup {
  defaults: SsmContextDefaults
  config: SsmTunnelConfig | null
}

export type SsmCheckState = "ok" | "fail" | "warn" | "skipped"

export interface SsmCheck {
  state: SsmCheckState
  /** One line: version found, or why it failed. */
  detail: string
  /** How to fix it, when `state` is not `ok`. */
  hint?: string
}

export interface SsmPreflightResult {
  awsCli: SsmCheck
  sessionManagerPlugin: SsmCheck
  credentials: SsmCheck
  /** DNS and TCP reachability of the endpoint without a tunnel. */
  endpoint: SsmCheck & {
    resolvedAddresses: string[]
    /** True when every resolved address is RFC 1918: a private endpoint. */
    private: boolean
  }
}

export const INSTANCE_ID_PATTERN = /^(i|mi)-[0-9a-f]{8,17}$/
