// The sandbox frame, on a different origin from the mock page (as ChatGPT's web-sandbox.oaiusercontent.com is from
// chatgpt.com). It renders the widget's HTML in an inner iframe, relays JSON-RPC between the host and the widget,
// reports the widget's content height so inline widgets size to their content, and provides window.openai:
// `/openai.js`, first in the widget's <head>, asks `mockOpenAI` here for it. Its globals come from the host
// (mock/globals); its functions are forwarded to the host (mock/openai) and answered there.

type Globals = Record<string, unknown>

type Load = { readonly type: "mock/load"; readonly html: string; readonly globals: Globals }

declare global {
  interface Window {
    /** Here, for `/openai.js` (openai.ts) in the widget's frame. */
    mockOpenAI?: (widget: Window) => Globals
    /** In the widget's frame: what `mockOpenAI` gave it. */
    openai?: Globals
  }
}

let inner: HTMLIFrameElement | undefined

let openai: Globals = {}

let nextCall = 1

const calls = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

const call =
  (name: string) =>
  (...args: Array<unknown>) => {
    const id = nextCall++
    window.parent.postMessage({ type: "mock/openai", id, name, args }, "*")

    return new Promise((resolve, reject) => calls.set(id, { resolve, reject }))
  }

// window.openai's functions as ChatGPT web has them (recorded 2026-10-11); the host answers them (App.tsx
// `answerWindowOpenai`).
const functions = [
  "callTool",
  "getFileDownloadUrl",
  "getFileMetadata",
  "notifyIntrinsicWidth",
  "openExternal",
  "requestCheckout",
  "requestClose",
  "requestConnectSheet",
  "requestDisplayMode",
  "requestLinkToConnector",
  "requestModal",
  "requestTargetedReply",
  "selectFiles",
  "sendFollowUpMessage",
  "setOpenInAppUrl",
  "setWidgetState",
  "share",
  "uploadFile"
]

let initialGlobals: Globals = {}

window.mockOpenAI = () => {
  openai = { ...initialGlobals, ...Object.fromEntries(functions.map((name) => [name, call(name)])) }

  return openai
}

const setGlobals = (globals: Globals) => {
  Object.assign(openai, globals)
  const widget = inner?.contentWindow as (Window & typeof globalThis) | null | undefined
  widget?.dispatchEvent(new widget.CustomEvent("openai:set_globals", { detail: { globals } }))
}

const load = ({ html, globals }: Load) => {
  inner?.remove()
  initialGlobals = globals
  inner = document.createElement("iframe")
  inner.sandbox.add("allow-scripts", "allow-same-origin", "allow-forms", "allow-popups")
  const shim = `<script src="${location.origin}/openai.js"></script>`
  inner.srcdoc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + shim) : shim + html
  inner.addEventListener("load", () => {
    const document = inner?.contentDocument

    if (!document) return
    new ResizeObserver(() =>
      window.parent.postMessage({ type: "mock/size", height: document.documentElement.scrollHeight }, "*")
    ).observe(document.body)
  })
  document.body.append(inner)
}

window.addEventListener("message", (event) => {
  if (event.source === window.parent) {
    const data = event.data

    if (data?.type === "mock/load") return load(data)

    if (data?.type === "mock/globals") return setGlobals(data.globals)

    if (data?.type === "mock/openai-result") {
      const waiting = calls.get(data.id)
      calls.delete(data.id)

      return data.error === undefined ? waiting?.resolve(data.result) : waiting?.reject(new Error(data.error))
    }

    inner?.contentWindow?.postMessage(data, "*")
  } else if (inner && event.source === inner.contentWindow) {
    window.parent.postMessage(event.data, "*")
  }
})

window.parent.postMessage({ type: "mock/ready" }, "*")
