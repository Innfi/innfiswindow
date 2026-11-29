import { PanelLeftClose, PanelLeftOpen, Pencil, Settings } from "lucide-react"
import { Suspense, useCallback, useEffect, useRef, useState } from "react"

import { ThemePicker } from "../components/ThemePicker"
import { Button } from "../components/ui/Button"
import { FieldSelectorInput } from "../components/ui/FieldSelectorInput"
import { GlobalFooter } from "../components/ui/GlobalFooter"
import { GlobalSearch } from "../components/ui/GlobalSearch"
import { Input } from "../components/ui/Input"
import { LabelSelectorInput } from "../components/ui/LabelSelectorInput"
import { NameFilterInput } from "../components/ui/NameFilterInput"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/Popover"
import { Toaster } from "../components/ui/Toaster"
import { TreeView } from "../components/ui/TreeView"
import { handleIpcError } from "../lib/ipc-error"
import { applyTheme } from "../lib/themes"
import { useAppStore } from "../store/app.store"
import { BottomDrawer } from "./components/BottomDrawer"
import { SettingsDialog } from "./components/SettingsDialog"
import { ViewTabBar } from "./components/ViewTabBar"
import {
  type AwsCredentialResult,
  type ConnectionStatus,
  useAwsCredentialNotifications,
} from "./hooks/useAwsCredentialNotifications"
import { useColorScheme } from "./hooks/useColorScheme"
import { resourceViews } from "./resourceViews"

function App(): JSX.Element {
  const [currentContext, setCurrentContext] = useState<string>("")
  const [clusterType, setClusterType] = useState<"EKS" | "AKS" | "Local">(
    "Local",
  )
  const colorScheme = useColorScheme()
  const [namespaces, setNamespaces] = useState<string[]>([])
  const selectedResourceType = useAppStore((s) => s.selectedResourceType)
  const themeId = useAppStore((s) => s.themeId)
  const selectedNamespace = useAppStore((s) => s.selectedNamespace)
  const setSelectedNamespace = useAppStore((s) => s.setSelectedNamespace)
  const selectedContext = useAppStore((s) => s.selectedContext)
  const contextAliases = useAppStore((s) => s.contextAliases)
  const setContextAlias = useAppStore((s) => s.setContextAlias)
  const settingsOpen = useAppStore((s) => s.settingsOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebarCollapsed = useAppStore((s) => s.toggleSidebarCollapsed)
  const [aliasPopoverOpen, setAliasPopoverOpen] = useState(false)
  const [aliasInput, setAliasInput] = useState("")
  const aliasInputRef = useRef<HTMLInputElement>(null)
  const [awsCredResult, setAwsCredResult] =
    useState<AwsCredentialResult | null>(null)
  const [connection, setConnection] = useState<ConnectionStatus | null>(null)

  const runAwsCredCheck = useCallback((): void => {
    window.api
      .checkAwsCredentials()
      .then(setAwsCredResult)
      .catch(() => setAwsCredResult({ valid: false, type: "none" }))
  }, [])

  // Probe the cluster; if the connection dropped, auto-attempt a reconnect
  // (which re-runs the exec credential plugin) before reporting it lost.
  const runConnectionCheck = useCallback(async (): Promise<void> => {
    const ctx = { contextName: selectedContext ?? undefined }
    try {
      let status = await window.api.k8s.checkConnection(ctx)
      if (!status.connected) {
        status = await window.api.k8s.reconnect(ctx)
      }
      setConnection(status)
    } catch (e) {
      setConnection({ connected: false, reason: "unknown", error: String(e) })
    }
  }, [selectedContext])

  const handleReconnect = useCallback(async (): Promise<void> => {
    try {
      const status = await window.api.k8s.reconnect({
        contextName: selectedContext ?? undefined,
      })
      setConnection(status)
      runAwsCredCheck()
    } catch (e) {
      setConnection({ connected: false, reason: "unknown", error: String(e) })
    }
  }, [selectedContext, runAwsCredCheck])

  useAwsCredentialNotifications({
    result: awsCredResult,
    connection,
    onRecheck: runAwsCredCheck,
    onReconnect: handleReconnect,
  })

  // Periodically re-check credentials (cheap, local) and the live connection.
  // Re-runs whenever the selected context changes.
  useEffect(() => {
    runAwsCredCheck()
    runConnectionCheck()
    const id = window.setInterval(() => {
      runAwsCredCheck()
      runConnectionCheck()
    }, 30000)
    return () => window.clearInterval(id)
  }, [runAwsCredCheck, runConnectionCheck])

  // Ctrl/Cmd+B folds the tree sidebar, as in most editors. Not while typing:
  // the shell drawer (xterm) and YAML editor take keys through a textarea,
  // and Ctrl+B means something there (readline, tmux prefix).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "b"
      ) {
        e.preventDefault()
        toggleSidebarCollapsed()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [toggleSidebarCollapsed])

  // Apply theme on mount and whenever themeId or colorScheme changes
  useEffect(() => {
    applyTheme(themeId, colorScheme)
  }, [themeId, colorScheme])

  useEffect(() => {
    window.api.k8s
      .getCurrentContext()
      .then(setCurrentContext)
      .catch((err) => handleIpcError(err, "kubeconfig"))
    window.api.k8s
      .getClusterType()
      .then(setClusterType)
      .catch((err) => handleIpcError(err, "cluster type"))
  }, [])

  useEffect(() => {
    const activeContext = selectedContext ?? currentContext
    if (!activeContext) return
    // The name filter is not reset here: setSelectedContext and view-tab
    // switches already set it, and a restored tab brings its own.
    window.api.k8s
      .listNamespaces({ contextName: selectedContext ?? undefined })
      .then((nsList) => setNamespaces(nsList.map((n) => n.name)))
      .catch((err) => handleIpcError(err, "namespaces"))
  }, [currentContext, selectedContext])

  const ResourceView = selectedResourceType
    ? resourceViews[selectedResourceType]
    : undefined

  // AWS rows have no namespace, labels or fields. Global AWS views also have
  // no context: the chips would fall back to the current kube context.
  const isAwsView = selectedResourceType?.startsWith("aws-") ?? false
  const showContextChips = !(isAwsView && selectedContext === null)

  return (
    <>
      <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
        {/* Top bar */}
        <div className="flex h-12 shrink-0 items-center border-b px-4">
          <span className="flex-1 font-semibold">Innfiswindow</span>
          <button
            onClick={() => setSettingsOpen(true)}
            className="rounded p-1 hover:bg-muted mr-1"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
          <ThemePicker />
          <GlobalSearch />
          {!isAwsView && (
            <select
              value={selectedNamespace ?? ""}
              onChange={(e) => setSelectedNamespace(e.target.value || null)}
              className="rounded border px-2 py-0.5 text-xs mr-2 ml-2 bg-background text-foreground"
            >
              <option value="">All Namespaces</option>
              {namespaces.map((ns) => (
                <option key={ns} value={ns}>
                  {ns}
                </option>
              ))}
            </select>
          )}
          <NameFilterInput />
          {!isAwsView && <LabelSelectorInput />}
          {!isAwsView && <FieldSelectorInput />}
          {showContextChips && (
            <span className="rounded border px-2 py-0.5 text-xs mr-2 ml-2">
              {clusterType}
            </span>
          )}
          {showContextChips &&
            (selectedContext ?? currentContext) &&
            (() => {
              const rawCtx = selectedContext ?? currentContext
              const alias = contextAliases[rawCtx]
              return (
                <div className="flex items-center gap-1">
                  <span
                    className="rounded border px-2 py-0.5 text-xs"
                    title={alias ? rawCtx : undefined}
                  >
                    {alias ?? rawCtx}
                  </span>
                  <Popover
                    open={aliasPopoverOpen}
                    onOpenChange={(open) => {
                      setAliasPopoverOpen(open)
                      if (open) {
                        setAliasInput(contextAliases[rawCtx] ?? "")
                        setTimeout(() => aliasInputRef.current?.focus(), 50)
                      }
                    }}
                  >
                    <PopoverTrigger asChild>
                      <button
                        className="rounded p-0.5 hover:bg-muted"
                        aria-label="Edit context alias"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-64">
                      <p className="text-xs font-semibold mb-1">
                        Context alias
                      </p>
                      <p className="text-xs text-muted-foreground mb-2 break-all">
                        {rawCtx}
                      </p>
                      <Input
                        ref={aliasInputRef}
                        value={aliasInput}
                        onChange={(e) => setAliasInput(e.target.value)}
                        placeholder="Short display name…"
                        maxLength={64}
                        className="mb-2 h-7 text-xs"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            setContextAlias(rawCtx, aliasInput)
                            setAliasPopoverOpen(false)
                          } else if (e.key === "Escape") {
                            setAliasPopoverOpen(false)
                          }
                        }}
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="h-6 text-xs flex-1"
                          onClick={() => {
                            setContextAlias(rawCtx, aliasInput)
                            setAliasPopoverOpen(false)
                          }}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-xs flex-1"
                          onClick={() => {
                            setContextAlias(rawCtx, "")
                            setAliasPopoverOpen(false)
                          }}
                        >
                          Clear
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              )
            })()}
        </div>

        {/* View tabs: each holds a cluster, resource type and drawer */}
        <ViewTabBar />

        {/* Body */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Tree + content row */}
          <div className="flex flex-1 overflow-hidden">
            {/* Left sidebar */}
            {sidebarCollapsed ? (
              <div className="flex w-8 shrink-0 flex-col items-center border-r h-full pt-1">
                <button
                  onClick={toggleSidebarCollapsed}
                  className="rounded p-1 hover:bg-muted"
                  aria-label="Expand sidebar"
                  title="Expand sidebar (Ctrl+B)"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex w-60 shrink-0 flex-col border-r h-full">
                <div className="flex shrink-0 justify-end px-1 pt-1">
                  <button
                    onClick={toggleSidebarCollapsed}
                    className="rounded p-1 hover:bg-muted"
                    aria-label="Collapse sidebar"
                    title="Collapse sidebar (Ctrl+B)"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <TreeView />
                </div>
              </div>
            )}

            {/* Main content */}
            <div className="flex-1 overflow-hidden">
              {ResourceView && (
                <Suspense
                  fallback={
                    <p className="p-4 text-sm text-muted-foreground">
                      Loading...
                    </p>
                  }
                >
                  <ResourceView />
                </Suspense>
              )}
            </div>
          </div>

          {/* Unified tabbed bottom drawer */}
          <BottomDrawer />
        </div>

        {/* Global footer */}
        <GlobalFooter />
      </div>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <Toaster position="bottom-right" duration={5000} />
    </>
  )
}

export default App
