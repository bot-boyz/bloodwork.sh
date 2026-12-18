import { SANDBOX_NOTICE } from "../content"

// The strip above the header on every page (bloodwork.sh runs in sandbox mode, content.ts): one line on a phone (the
// short notice), and from lg exactly 2.25rem tall, which App.tsx's FILL counts on.
export const Sandbox = () => (
  <p
    data-sandbox
    className="m-0 bg-oxblood px-4 py-2 text-center font-mono text-bone text-xs leading-relaxed sm:px-8 lg:flex lg:h-9 lg:items-center lg:justify-center lg:py-0"
  >
    <span>
      <span className="text-plasma">{SANDBOX_NOTICE.lead}</span>{" "}
      <span className="sm:hidden">{SANDBOX_NOTICE.short}</span>
      <span className="hidden sm:inline">{SANDBOX_NOTICE.rest}</span>
    </span>
  </p>
)
