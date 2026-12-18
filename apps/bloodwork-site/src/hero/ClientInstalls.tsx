import { useId, useState } from "react"
import { track } from "../analytics"
import { CLIENT_INSTALLS, type InstallStep } from "../content"
import { cn } from "../lib/utils"
import { useCopy } from "./useCopy"

// Under the setup prompt, one quiet line ("or add it to Claude ChatGPT …"): a chip per client, each opening that client's own way to add the server (CLIENT_INSTALLS),
// for people who'd rather add it themselves. None is open at first, and a chip closes its own panel. It's its own
// state, apart from the hero's reels. It takes the prompt's width and never sets it (`w-0 min-w-full`), so a long
// command scrolls inside its row instead of widening the block.
export const ClientInstalls = () => {
  const [open, setOpen] = useState<string | null>(null)
  const panel = useId()
  const client = CLIENT_INSTALLS.find((option) => option.id === open)

  return (
    <div className="mt-3 w-0 min-w-full font-mono text-[13px]">
      <div className="flex flex-wrap items-center text-xs">
        <span className="mr-1 text-ash">or add it to</span>
        {CLIENT_INSTALLS.map((option) => (
          <button
            key={option.id}
            type="button"
            data-client={option.id}
            aria-expanded={option.id === open}
            aria-controls={panel}
            onClick={() => {
              if (option.id !== open) track("install_opened", { client: option.id })
              setOpen(option.id === open ? null : option.id)
            }}
            className={cn(
              "h-7 cursor-pointer border-0 bg-transparent px-2 font-mono text-xs transition-colors",
              option.id === open ? "text-arterial" : "text-bone hover:text-arterial"
            )}
          >
            {option.name}
          </button>
        ))}
      </div>
      <div id={panel} data-client-panel={open ?? undefined} hidden={!client}>
        {client && (
          <div className="mt-3 flex flex-col gap-2 border border-vein bg-crypt p-4 text-bone leading-[1.7]">
            {client.steps.map((step) => (
              <Step
                key={"command" in step ? step.command : "link" in step ? step.link : step.text}
                client={client.id}
                step={step}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const Step = ({ client, step }: { client: string; step: InstallStep }) => {
  if ("command" in step) return <Command client={client} text={step.command} />

  if ("link" in step)
    return (
      <a
        href={step.link}
        onClick={() => track("install_link_clicked", { client })}
        className="inline-flex h-9 w-fit items-center rounded-sm bg-arterial px-4 font-medium text-sm text-void no-underline transition-colors hover:bg-bone"
      >
        {step.label}
      </a>
    )

  return <p className="m-0 text-ash">{step.text}</p>
}

const Command = ({ client, text }: { client: string; text: string }) => {
  const { copied, copy } = useCopy()

  return (
    <div className="flex items-center gap-3 border border-vein px-3 py-2">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-pre">{text}</code>
      <button
        type="button"
        data-copy-command
        onClick={() => {
          copy(text)
          track("install_command_copied", { client })
        }}
        className="shrink-0 cursor-pointer border-0 bg-transparent font-mono text-arterial text-xs hover:text-bone"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  )
}
