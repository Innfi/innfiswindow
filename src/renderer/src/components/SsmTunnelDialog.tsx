import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Loader2,
  MinusCircle,
  XCircle,
} from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import type {
  SsmCheck,
  SsmCheckState,
  SsmPreflightResult,
  SsmTunnelSetup,
} from "../../../shared/ssm"
import { INSTANCE_ID_PATTERN } from "../../../shared/ssm"
import { Button } from "../../components/ui/Button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/Dialog"
import { Input } from "../../components/ui/Input"
import { Label } from "../../components/ui/Label"
import { normalizeIpcError } from "../../lib/ipc-error"
import { cn } from "../../lib/utils"

interface SsmTunnelDialogProps {
  /** The EKS context being set up; the dialog is closed when null. */
  contextName: string | null
  displayName?: string
  onOpenChange: (open: boolean) => void
  /** Called after a save or remove, with whether a tunnel is now configured. */
  onChanged?: (contextName: string, configured: boolean) => void
}

/** The port the preview command uses when the form leaves it on auto. */
const PREVIEW_AUTO_PORT = 8443

export function SsmTunnelDialog({
  contextName,
  displayName,
  onOpenChange,
  onChanged,
}: SsmTunnelDialogProps): JSX.Element {
  const open = contextName !== null
  const [setup, setSetup] = useState<SsmTunnelSetup | null>(null)
  const [targetInstanceId, setTargetInstanceId] = useState("")
  const [region, setRegion] = useState("")
  const [profile, setProfile] = useState("")
  const [localPort, setLocalPort] = useState("")
  const [preflight, setPreflight] = useState<SsmPreflightResult | null>(null)
  const [checking, setChecking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const runChecks = useCallback(
    async (ctx: string, p: string, r: string): Promise<void> => {
      setChecking(true)
      try {
        setPreflight(
          await window.api.ssm.preflight({
            contextName: ctx,
            profile: p,
            region: r,
          }),
        )
      } catch (e) {
        setError(normalizeIpcError(e))
      } finally {
        setChecking(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!contextName) return
    let cancelled = false
    setSetup(null)
    setPreflight(null)
    setError(null)
    setCopied(false)
    window.api.ssm
      .getTunnelSetup({ contextName })
      .then((s) => {
        if (cancelled) return
        setSetup(s)
        const p = s.config?.profile ?? s.defaults.profile ?? ""
        const r = s.config?.region ?? s.defaults.region ?? ""
        setTargetInstanceId(s.config?.targetInstanceId ?? "")
        setRegion(r)
        setProfile(p)
        setLocalPort(s.config?.localPort ? String(s.config.localPort) : "")
        void runChecks(contextName, p, r)
      })
      .catch((e) => {
        if (!cancelled) setError(normalizeIpcError(e))
      })
    return () => {
      cancelled = true
    }
  }, [contextName, runChecks])

  const instanceIdValid = INSTANCE_ID_PATTERN.test(targetInstanceId.trim())
  const portValue = localPort.trim() === "" ? 0 : Number(localPort)
  const portValid =
    Number.isInteger(portValue) &&
    (portValue === 0 || (portValue >= 1024 && portValue <= 65535))
  const canSave =
    !!contextName && instanceIdValid && region.trim() !== "" && portValid

  const endpointHost = setup?.defaults.endpointHost ?? null
  const command = endpointHost
    ? buildCommand({
        targetInstanceId: targetInstanceId.trim() || "<instance-id>",
        endpointHost,
        endpointPort: setup?.defaults.endpointPort ?? 443,
        localPort: portValue || PREVIEW_AUTO_PORT,
        region: region.trim(),
        profile: profile.trim(),
      })
    : null

  const handleSave = async (): Promise<void> => {
    if (!contextName) return
    setSaving(true)
    setError(null)
    try {
      await window.api.ssm.setTunnel({
        contextName,
        targetInstanceId: targetInstanceId.trim(),
        region: region.trim(),
        profile: profile.trim(),
        localPort: portValue,
      })
      onChanged?.(contextName, true)
      onOpenChange(false)
    } catch (e) {
      setError(normalizeIpcError(e))
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async (): Promise<void> => {
    if (!contextName) return
    setSaving(true)
    setError(null)
    try {
      await window.api.ssm.deleteTunnel({ contextName })
      onChanged?.(contextName, false)
      onOpenChange(false)
    } catch (e) {
      setError(normalizeIpcError(e))
    } finally {
      setSaving(false)
    }
  }

  const handleCopy = (): void => {
    if (!command) return
    navigator.clipboard
      .writeText(command)
      .then(() => setCopied(true))
      .catch(() => setCopied(false))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onClose={() => onOpenChange(false)}
        className="max-h-[90vh] max-w-xl overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>SSM tunnel</DialogTitle>
          <DialogDescription>
            Reach the private API endpoint of{" "}
            <span className="font-mono">{displayName ?? contextName}</span>{" "}
            through a bastion instance with AWS Systems Manager port forwarding.
          </DialogDescription>
        </DialogHeader>

        {setup && (
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 rounded-md border bg-muted/40 p-3 text-xs">
            <dt className="text-muted-foreground">Endpoint</dt>
            <dd className="break-all font-mono">
              {endpointHost ?? "—"}
              {endpointHost && `:${setup.defaults.endpointPort}`}
            </dd>
            <dt className="text-muted-foreground">Account</dt>
            <dd className="font-mono">{setup.defaults.accountId ?? "—"}</dd>
            <dt className="text-muted-foreground">Region</dt>
            <dd className="font-mono">{setup.defaults.region ?? "—"}</dd>
          </dl>
        )}

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ssm-target">Bastion instance ID</Label>
            <Input
              id="ssm-target"
              value={targetInstanceId}
              onChange={(e) => setTargetInstanceId(e.target.value)}
              placeholder="i-0123456789abcdef0"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={targetInstanceId !== "" && !instanceIdValid}
            />
            <p className="text-xs text-muted-foreground">
              An EC2 instance in the cluster VPC running the SSM agent, allowed
              to reach the control plane on port{" "}
              {setup?.defaults.endpointPort ?? 443}.
            </p>
            {targetInstanceId !== "" && !instanceIdValid && (
              <p className="text-xs text-destructive">
                Expected an instance ID such as i-0123456789abcdef0.
              </p>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ssm-region">Region</Label>
              <Input
                id="ssm-region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="ap-northeast-2"
                spellCheck={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ssm-profile">AWS profile</Label>
              <Input
                id="ssm-profile"
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                placeholder="default"
                spellCheck={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ssm-port">Local port</Label>
              <Input
                id="ssm-port"
                value={localPort}
                onChange={(e) => setLocalPort(e.target.value)}
                placeholder="auto"
                inputMode="numeric"
                aria-invalid={!portValid}
              />
            </div>
          </div>
          {!portValid && (
            <p className="text-xs text-destructive">
              Local port must be empty (auto) or 1024–65535.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Preflight</h3>
            <Button
              variant="outline"
              size="sm"
              disabled={!contextName || checking}
              onClick={() =>
                contextName &&
                void runChecks(contextName, profile.trim(), region.trim())
              }
            >
              {checking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {checking ? "Checking..." : "Run checks"}
            </Button>
          </div>
          <ul className="space-y-1.5" data-testid="ssm-preflight">
            <CheckRow
              label="AWS CLI"
              check={preflight?.awsCli}
              loading={checking}
            />
            <CheckRow
              label="Session Manager plugin"
              check={preflight?.sessionManagerPlugin}
              loading={checking}
            />
            <CheckRow
              label="Credentials"
              check={preflight?.credentials}
              loading={checking}
            />
            <CheckRow
              label="Direct access"
              check={preflight?.endpoint}
              loading={checking}
            />
          </ul>
        </div>

        {command && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Command</h3>
              <Button variant="ghost" size="sm" onClick={handleCopy}>
                <Copy className="h-3.5 w-3.5" />
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="whitespace-pre-wrap break-all rounded-md border bg-muted/40 p-2 font-mono text-[11px]">
              {command}
            </pre>
            <p className="text-xs text-muted-foreground">
              The app will run this for you and point the context at{" "}
              <span className="font-mono">127.0.0.1</span>, keeping TLS verified
              against <span className="font-mono">{endpointHost}</span>. Your
              kubeconfig is not changed.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="items-center">
          {setup?.config && (
            <Button
              variant="ghost"
              className="mr-auto text-destructive"
              onClick={handleRemove}
              disabled={saving}
            >
              Remove tunnel
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!canSave || saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const checkIcon: Record<SsmCheckState, JSX.Element> = {
  ok: <CheckCircle2 className="h-4 w-4 text-green-600" />,
  warn: <AlertTriangle className="h-4 w-4 text-amber-500" />,
  fail: <XCircle className="h-4 w-4 text-destructive" />,
  skipped: <MinusCircle className="h-4 w-4 text-muted-foreground" />,
}

function CheckRow({
  label,
  check,
  loading,
}: {
  label: string
  check?: SsmCheck
  loading: boolean
}): JSX.Element {
  return (
    <li className="flex gap-2 text-xs" data-state={check?.state ?? "pending"}>
      <span className="mt-0.5 shrink-0">
        {loading || !check ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          checkIcon[check.state]
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{label}</div>
        {check && !loading && (
          <>
            <div
              className={cn(
                "break-all text-muted-foreground",
                check.state === "fail" && "text-destructive",
              )}
            >
              {check.detail}
            </div>
            {check.hint && (
              <div className="text-muted-foreground">{check.hint}</div>
            )}
          </>
        )}
      </div>
    </li>
  )
}

function buildCommand(args: {
  targetInstanceId: string
  endpointHost: string
  endpointPort: number
  localPort: number
  region: string
  profile: string
}): string {
  // Shorthand parameters need no quoting in PowerShell, cmd or POSIX shells.
  const parts = [
    "aws ssm start-session",
    `--target ${args.targetInstanceId}`,
    "--document-name AWS-StartPortForwardingSessionToRemoteHost",
    `--parameters host=${args.endpointHost},portNumber=${args.endpointPort},localPortNumber=${args.localPort}`,
  ]
  if (args.region) parts.push(`--region ${args.region}`)
  if (args.profile) parts.push(`--profile ${args.profile}`)
  return parts.join(" ")
}
