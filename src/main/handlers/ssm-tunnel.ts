import { execFile } from "child_process"
import { promises as dns } from "dns"
import { app } from "electron"
import * as fs from "fs"
import { connect } from "net"
import { join } from "path"
import type { KubeConfig } from "@kubernetes/client-node"

import {
  INSTANCE_ID_PATTERN,
  type SsmCheck,
  type SsmContextDefaults,
  type SsmPreflightResult,
  type SsmTunnelConfig,
  type SsmTunnelSetup,
} from "../../shared/ssm"
import { parseEksClusterArn } from "./cluster"

// ---------------------------------------------------------------------------
// Config store: one JSON file in userData, keyed by context name. Holds no
// secrets — instance IDs, regions and profile names only.
// ---------------------------------------------------------------------------

type StoredConfigs = Record<string, Omit<SsmTunnelConfig, "contextName">>

function getConfigPath(): string {
  return join(app.getPath("userData"), "ssm-tunnels.json")
}

function readConfigs(): StoredConfigs {
  try {
    const parsed = JSON.parse(fs.readFileSync(getConfigPath(), "utf-8"))
    return parsed && typeof parsed === "object" ? (parsed as StoredConfigs) : {}
  } catch {
    return {}
  }
}

function writeConfigs(configs: StoredConfigs): void {
  fs.writeFileSync(getConfigPath(), JSON.stringify(configs, null, 2), "utf-8")
}

export function getSsmTunnelConfig(
  contextName: string,
): SsmTunnelConfig | null {
  const stored = readConfigs()[contextName]
  return stored ? { ...stored, contextName } : null
}

/** Names of the contexts that have a saved tunnel. */
export function listSsmTunnelContexts(): string[] {
  return Object.keys(readConfigs())
}

export function validateSsmTunnelConfig(
  config: SsmTunnelConfig,
): string | null {
  if (!INSTANCE_ID_PATTERN.test(config.targetInstanceId.trim())) {
    return "Target must be an instance ID such as i-0123456789abcdef0."
  }
  if (!/^[a-z]{2}(-gov)?-[a-z]+-\d$/.test(config.region.trim())) {
    return "Region must look like ap-northeast-2."
  }
  if (/\s/.test(config.profile.trim())) {
    return "Profile names cannot contain spaces."
  }
  const port = config.localPort
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    return "Local port must be 0 (auto) or 1–65535."
  }
  if (port !== 0 && port < 1024) {
    return "Local port must be 1024 or higher."
  }
  return null
}

export function setSsmTunnelConfig(config: SsmTunnelConfig): SsmTunnelConfig {
  const invalid = validateSsmTunnelConfig(config)
  if (invalid) throw new Error(invalid)
  const configs = readConfigs()
  const saved: SsmTunnelConfig = {
    contextName: config.contextName,
    targetInstanceId: config.targetInstanceId.trim(),
    region: config.region.trim(),
    profile: config.profile.trim(),
    localPort: config.localPort,
  }
  configs[config.contextName] = {
    targetInstanceId: saved.targetInstanceId,
    region: saved.region,
    profile: saved.profile,
    localPort: saved.localPort,
  }
  writeConfigs(configs)
  return saved
}

export function deleteSsmTunnelConfig(contextName: string): void {
  const configs = readConfigs()
  if (!(contextName in configs)) return
  delete configs[contextName]
  writeConfigs(configs)
}

// ---------------------------------------------------------------------------
// Kubeconfig defaults
// ---------------------------------------------------------------------------

interface ExecConfig {
  args?: string[]
  env?: { name: string; value: string }[] | null
}

/** The profile `aws eks get-token` runs with, if the kubeconfig names one. */
function execProfile(exec: ExecConfig | undefined): string | null {
  const fromEnv = exec?.env?.find((e) => e.name === "AWS_PROFILE")?.value
  if (fromEnv) return fromEnv
  const args = exec?.args ?? []
  const i = args.indexOf("--profile")
  return i >= 0 && args[i + 1] ? args[i + 1] : null
}

export function getSsmContextDefaults(
  kc: KubeConfig,
  contextName: string,
): SsmContextDefaults {
  const ctx = kc.getContextObject(contextName)
  const cluster = ctx ? kc.getCluster(ctx.cluster) : null
  const user = ctx ? kc.getUser(ctx.user) : null
  const arn = ctx ? parseEksClusterArn(ctx.cluster) : null

  let endpointHost: string | null = null
  let endpointPort = 443
  try {
    if (cluster?.server) {
      const url = new URL(cluster.server)
      endpointHost = url.hostname
      if (url.port) endpointPort = Number(url.port)
    }
  } catch {
    endpointHost = null
  }

  return {
    contextName,
    endpointHost,
    endpointPort,
    region: arn?.awsRegion ?? null,
    accountId: arn?.awsAccountId ?? null,
    profile: execProfile(user?.exec as ExecConfig | undefined),
  }
}

export function getSsmTunnelSetup(
  kc: KubeConfig,
  contextName: string,
): SsmTunnelSetup {
  return {
    defaults: getSsmContextDefaults(kc, contextName),
    config: getSsmTunnelConfig(contextName),
  }
}

// ---------------------------------------------------------------------------
// Preflight
// ---------------------------------------------------------------------------

interface RunResult {
  ok: boolean
  missing: boolean
  stdout: string
  stderr: string
}

function run(cmd: string, args: string[], timeout: number): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { timeout, windowsHide: true },
      (err, stdout, stderr) => {
        const code = (err as NodeJS.ErrnoException | null)?.code
        resolve({
          ok: !err,
          missing: code === "ENOENT",
          stdout: String(stdout ?? "").trim(),
          stderr: String(stderr ?? "").trim(),
        })
      },
    )
  })
}

function lastLine(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  return lines[lines.length - 1] ?? ""
}

async function checkAwsCli(): Promise<SsmCheck> {
  const r = await run("aws", ["--version"], 10_000)
  if (r.missing) {
    return {
      state: "fail",
      detail: "aws CLI not found on PATH.",
      hint: "Install AWS CLI v2, then restart the app.",
    }
  }
  if (!r.ok) {
    return {
      state: "fail",
      detail: lastLine(r.stderr) || "aws --version failed.",
    }
  }
  const version = r.stdout || r.stderr
  if (/^aws-cli\/1\./.test(version)) {
    return {
      state: "warn",
      detail: version,
      hint: "AWS CLI v1 is old; v2 is recommended for SSM port forwarding.",
    }
  }
  return { state: "ok", detail: version.split(" ")[0] ?? version }
}

async function checkSessionManagerPlugin(): Promise<SsmCheck> {
  const r = await run("session-manager-plugin", ["--version"], 10_000)
  if (r.missing) {
    return {
      state: "fail",
      detail: "session-manager-plugin not found on PATH.",
      hint: "Install the Session Manager plugin for the AWS CLI, then restart the app.",
    }
  }
  if (!r.ok) {
    return {
      state: "fail",
      detail: lastLine(r.stderr) || "session-manager-plugin --version failed.",
    }
  }
  return { state: "ok", detail: `session-manager-plugin ${r.stdout}` }
}

async function checkCredentials(
  profile: string,
  region: string,
  expectedAccountId: string | null,
): Promise<SsmCheck> {
  const args = ["sts", "get-caller-identity", "--output", "json"]
  if (region) args.push("--region", region)
  if (profile) args.push("--profile", profile)
  const r = await run("aws", args, 20_000)
  if (!r.ok) {
    const msg = lastLine(r.stderr) || "aws sts get-caller-identity failed."
    return {
      state: "fail",
      detail: msg,
      hint: /sso|token.*expired|expired/i.test(msg)
        ? `Run: aws sso login${profile ? ` --profile ${profile}` : ""}`
        : "Check the profile name and your AWS credentials.",
    }
  }
  try {
    const identity = JSON.parse(r.stdout) as { Account?: string; Arn?: string }
    const arn = identity.Arn ?? "unknown principal"
    if (expectedAccountId && identity.Account !== expectedAccountId) {
      return {
        state: "warn",
        detail: `${arn} is in account ${identity.Account}, cluster is in ${expectedAccountId}.`,
        hint: "The bastion must be reachable from this identity; pick the profile for the cluster's account unless cross-account SSM is set up.",
      }
    }
    return { state: "ok", detail: arn }
  } catch {
    return { state: "ok", detail: "Credentials valid." }
  }
}

function isPrivateIPv4(addr: string): boolean {
  const p = addr.split(".").map(Number)
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false
  return (
    p[0] === 10 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168)
  )
}

function tcpProbe(
  host: string,
  port: number,
  timeout: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port })
    const done = (ok: boolean): void => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeout, () => done(false))
    socket.once("connect", () => done(true))
    socket.once("error", () => done(false))
  })
}

async function checkEndpoint(
  host: string | null,
  port: number,
): Promise<SsmPreflightResult["endpoint"]> {
  if (!host) {
    return {
      state: "fail",
      detail: "The context has no server URL.",
      resolvedAddresses: [],
      private: false,
    }
  }
  let addresses: string[] = []
  try {
    addresses = (await dns.lookup(host, { all: true })).map((a) => a.address)
  } catch {
    return {
      state: "warn",
      detail: `${host} does not resolve from this machine.`,
      hint: "Private-only endpoints may not resolve outside the VPC. The tunnel resolves it on the bastion instead.",
      resolvedAddresses: [],
      private: true,
    }
  }
  const isPrivate = addresses.length > 0 && addresses.every(isPrivateIPv4)
  const reachable = await tcpProbe(host, port, 3000)
  if (reachable) {
    return {
      state: "ok",
      detail: `Reachable directly (${addresses.join(", ")}). A tunnel is optional here.`,
      resolvedAddresses: addresses,
      private: isPrivate,
    }
  }
  return {
    state: "warn",
    detail: isPrivate
      ? `Private endpoint (${addresses.join(", ")}), not reachable directly.`
      : `Not reachable directly (${addresses.join(", ")}).`,
    hint: "Expected for a private cluster: the SSM tunnel is how you reach it.",
    resolvedAddresses: addresses,
    private: isPrivate,
  }
}

export async function runSsmPreflight(
  kc: KubeConfig,
  args: { contextName: string; profile: string; region: string },
): Promise<SsmPreflightResult> {
  const defaults = getSsmContextDefaults(kc, args.contextName)
  const [awsCli, sessionManagerPlugin, endpoint] = await Promise.all([
    checkAwsCli(),
    checkSessionManagerPlugin(),
    checkEndpoint(defaults.endpointHost, defaults.endpointPort),
  ])
  const credentials: SsmCheck =
    awsCli.state === "fail"
      ? { state: "skipped", detail: "Needs the aws CLI." }
      : await checkCredentials(args.profile, args.region, defaults.accountId)
  return { awsCli, sessionManagerPlugin, credentials, endpoint }
}
