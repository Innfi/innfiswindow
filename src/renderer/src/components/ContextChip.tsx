import { Pencil } from "lucide-react"
import { useRef, useState } from "react"

import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../components/ui/Popover"
import { useAppStore } from "../../store/app.store"

/**
 * The app bar's context chip: the context's alias (or its name), and a popover
 * to set or clear that alias.
 */
export function ContextChip({
  contextName: rawCtx,
}: {
  contextName: string
}): JSX.Element {
  const contextAliases = useAppStore((s) => s.contextAliases)
  const setContextAlias = useAppStore((s) => s.setContextAlias)
  const [aliasPopoverOpen, setAliasPopoverOpen] = useState(false)
  const [aliasInput, setAliasInput] = useState("")
  const aliasInputRef = useRef<HTMLInputElement>(null)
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
          <p className="text-xs font-semibold mb-1">Context alias</p>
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
}
