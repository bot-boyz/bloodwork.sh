# chatgpt-plugin-mock

A stand-in for ChatGPT web as an MCP Apps host, for building a plugin's widget without a tunnel: it calls the plugin's tools over MCP and renders their widgets the way ChatGPT does. It knows nothing about any particular plugin. Point it at an MCP server URL.

```sh
MCP_URL=http://mcp.localhost:8710/ bun run dev   # http://localhost:8704 (bloodwork's MCP under `bun run dev` is the default)
```

- **Controls** ([DialKit](https://www.dialkit.dev/), top right; draggable, collapses to an icon, values kept in localStorage):
  - **Tool:** pick a tool, give its JSON arguments and **Run** it (as the model would); resend the result; tear the widget down.
  - **Host:** theme, layout (`inline`, `split`, `expanded`; it also follows the widget's display mode requests), device (`desktop`, `mobile` 390×844, `ios` 420×912: ChatGPT's iOS app), the country in the `openai/userLocation` hint sent in each tool call's `_meta` (`none`, `US`, `CA`, `GB`), a deep link path (below), whether ChatGPT's style variables are sent, and hot reload.
- **Deep links:** with a path in the Host panel's **deepLink** (e.g. `/designs/d_…`), running a tool with a `global` entrypoint (the sidebar app a deep link opens) sends `hostContext["openai/deepLink"] = { url }` in the shape **deepLinkShape** picks: `plugins` (the documented `https://chatgpt.com/plugins/chatgpt-plugin-mock/app/<tool>?path=<encoded path>`) or `mcp-app` (`https://chatgpt.com/mcp-app/chatgpt-plugin-mock/<tool>#<path>`, the page ChatGPT web redirects a plugin link to). What ChatGPT actually puts in `url` hasn't been recorded yet, so widgets should accept both, the bare path and the hash alone.
- **Scripting** (e2e): `window.mock.run(tool, args)` runs a tool as the model would; `window.mock.set(control, value)` sets a Host control (`theme`, `layout`, `device`, `userLocation`, `deepLink`, …).
- **Messages** (bottom left, minimizes to a pill): every JSON-RPC message and `window.openai` call between the host and the widget; click one to see it. The dot shows whether the MCP server answers.
- **Hot reload:** the mock polls `tools/list` every second. When a tool's widget URI changes (bloodwork puts a hash of the HTML in it, and `alchemy dev` rebuilds the widget on any change under `src/widget/`), the widget remounts with the same input and result, the way a ChatGPT reload does.
- **Frames:** the widget runs in a sandbox frame on `127.0.0.1` while the mock is on `localhost`, so it gets a separate origin as it does on ChatGPT (`web-sandbox.oaiusercontent.com`). The sandbox provides `window.openai`, relays JSON-RPC, and reports the content height.
- **Files:** `window.openai.selectFiles()` (ChatGPT's "Add from Library") opens a file picker and stores the files in the mock server; `uploadFile(file)` stores a `File` the widget picked itself and returns `{ fileId }`; `getFileDownloadUrl` returns `http://localhost:8704/files/<id>`, which both the widget and the plugin's server can fetch .

## What it copies from ChatGPT

The behavior was recorded from ChatGPT web on 2026-10-11 with a host probe, a debugging plugin installed in real ChatGPT that logs everything the host sends.

- **Placement.** On desktop a tool's widget opens in the split pane: the iframe is 53 px below the top, from the end of the 482 px thread to the right edge. `displayMode` is `fullscreen`, whatever the resource prefers. "Enter full screen" widens the pane over the thread to the 52 px rail; it is still `fullscreen`, and the composer floats over the bottom 68 px (560 px wide, centred). On mobile the widget opens as a sheet below a 53 px header. In the iOS app a full-screen widget takes the whole screen: ChatGPT's header (close, title, menu) fades over its top 122 px and the composer floats over its bottom, and it sends `safeAreaInsets` `{top: 122, bottom: 118}` (the bottom grows with the keyboard; inline, all 0), `platform: "mobile"`, and `userAgent.device` `{type: "mobile", platform: "native", os: "ios"}` (recorded 2026-10-14). Inline it is up to 768 px wide (358 px on mobile).
- **Close viewer.** The widget is not torn down: it moves inline into the thread. ChatGPT never sent `ui/resource-teardown`.
- **Host context.**
  - Sent: `theme`, `displayMode`, `availableDisplayModes: ["inline", "fullscreen"]`, `containerDimensions`, `safeAreaInsets` (0, except the `ios` device in full screen), `locale`, `timeZone`, `platform: "web"` (`"mobile"` for `ios`), `userAgent: "chatgpt"`, `deviceCapabilities`, `toolInfo`, and three `openai/*` keys.
  - `containerDimensions` is `{ maxWidth }` inline and `{ maxHeight, maxWidth }` in the pane.
  - `styles.variables` carries 76 CSS variables (colors, fonts, radii, shadows), copied in `src/chatgpt-styles.json`. There is no `styles.css`.
- **Inline height** follows the widget's content, and `ui/notifications/size-changed` is honored exactly. In the pane, neither changes anything.
- **`window.openai`** has the 18 functions and the globals listed in `src/sandbox.ts` and `App.tsx` (no `notifyIntrinsicHeight`). The widget's origin is a per-app subdomain of `web-sandbox.oaiusercontent.com`, the same as its parent frame's.
- **Requests.**
  - `ui/request-display-mode` works for `inline` and `fullscreen`. PiP is ignored.
  - `ui/open-link` and `openExternal` ask "Open external link?" first.
  - `ui/message` and `sendFollowUpMessage` are sent as a hidden user message: no bubble appears, but the model replies.
  - Tool calls from the widget need no approval.

## Not modelled yet

- More than one widget in a thread. ChatGPT keeps an earlier widget mounted, inline, when a later tool call takes the pane.
- `widgetState` across reloads. ChatGPT restores it per widget instance.
- The model's side: nothing replies to messages.
- ChatGPT silently drops a widget's `tools/call` with a large payload (a ~50 KB report never reached the server, and no answer came back); the mock passes it through. Tools marked `openai/visibility: private` are callable from the widget.
