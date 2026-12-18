"use client"

import { Radio as RadioPrimitive } from "@base-ui/react/radio"
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group"
import * as React from "react"

import { cn } from "@/lib/utils"

function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive>) {
  return <RadioGroupPrimitive data-slot="radio-group" className={cn("flex flex-col gap-3", className)} {...props} />
}

/** A radio drawn as a chip: the chosen one is void on arterial. */
function RadioChip({ className, ...props }: React.ComponentProps<typeof RadioPrimitive.Root>) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-chip"
      className={cn(
        "inline-flex h-10 items-center justify-center border border-vein bg-transparent px-3 font-mono text-sm text-bone tabular-nums transition-colors outline-none select-none hover:border-ash focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-arterial disabled:pointer-events-none disabled:opacity-40 data-[checked]:border-arterial data-[checked]:bg-arterial data-[checked]:text-void",
        className
      )}
      {...props}
    />
  )
}

export { RadioChip, RadioGroup }
