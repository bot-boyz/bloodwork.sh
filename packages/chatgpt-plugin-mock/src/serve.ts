// The mock host's dev server: the mock page and the sandbox frame (with hot reload), window.openai's shim, a proxy to
// the plugin's MCP server, and a small file store standing in for ChatGPT's file library (window.openai.selectFiles /
// getFileDownloadUrl).
import index from "./index.html"
import sandbox from "./sandbox.html"

const mcpUrl = process.env.MCP_URL ?? "http://mcp.localhost:8710/"

const port = Number(process.env.PORT ?? 8704)

const files = new Map<string, File>()

const shim = await Bun.build({ entrypoints: [`${import.meta.dir}/openai.ts`], target: "browser" })

if (!shim.success) throw new AggregateError(shim.logs, "openai shim build failed")

const openaiJs = await shim.outputs[0]!.text()

const server = Bun.serve({
  port,
  development: { hmr: true, console: true },
  routes: {
    "/": index,
    // Served on 127.0.0.1 while the mock is on localhost: a separate origin, like ChatGPT's sandbox domain.
    "/sandbox": sandbox,
    "/openai.js": new Response(openaiJs, { headers: { "content-type": "text/javascript" } }),
    "/mcp": {
      POST: async (request) => {
        const headers = new Headers()

        for (const name of ["content-type", "accept", "mcp-protocol-version", "mcp-method", "mcp-name"]) {
          const value = request.headers.get(name)

          if (value !== null) headers.set(name, value)
        }

        const body = await request.text()

        const response = await fetch(mcpUrl, { method: "POST", headers, body })

        return new Response(response.body, { status: response.status, headers: response.headers })
      }
    },
    "/files": {
      POST: async (request) => {
        const file = (await request.formData()).get("file")

        if (!(file instanceof File)) return new Response("expected a `file` field", { status: 400 })
        const id = `file_${crypto.randomUUID().replaceAll("-", "")}`
        files.set(id, file)

        return Response.json({ fileId: id, fileName: file.name, mimeType: file.type })
      }
    },
    "/files/:id": (request) => {
      const file = files.get(request.params.id)

      return file ? new Response(file, { headers: { "content-type": file.type } }) : new Response(null, { status: 404 })
    }
  }
})

console.log(`chatgpt-plugin-mock on ${server.url} → ${mcpUrl}`)
