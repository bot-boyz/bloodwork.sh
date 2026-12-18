// Cloudflare Sandboxes for e2e/bloodwork-agents.ts. Every request carries `Authorization: Bearer <TOKEN>`. Each sandbox
// is an AgentSandbox Durable Object, named by the caller, and the container it starts from the AgentImage image:
//
//   POST   /sandboxes/<name>                  start it (a no-op when it's running)
//   POST   /sandboxes/<name>/exec             {argv, cwd?, env?, timeoutMs?} → {id}; the command runs in the background
//   GET    /sandboxes/<name>/exec/<id>        {done: false} | {done: true, exitCode, stdout, stderr, timedOut}
//   GET    /sandboxes/<name>/file?path=<abs>  the file's bytes, 404 when it doesn't exist
//   PUT    /sandboxes/<name>/file?path=<abs>  write the body to it
//   DELETE /sandboxes/<name>                  destroy the container
//
// Commands run in the background and are polled because an agent's run takes minutes, longer than a request should be
// held open. A container's filesystem lasts only while it runs; it sleeps after 20 idle minutes.
import "./env.ts"
import { Files, SandboxFileError } from "@cloudflare/sandbox"
import { DurableObject } from "cloudflare:workers"

const IMAGE = "AgentImage"

const IDLE_MS = 20 * 60_000

type ExecRequest = { argv: Array<string>; cwd?: string; env?: Record<string, string>; timeoutMs?: number }

type ExecResult = { exitCode: number; stdout: string; stderr: string; timedOut: boolean }

export class AgentSandbox extends DurableObject<Cloudflare.Env> {
  // Commands by id, undefined while running; in memory only, like the container they ran in.
  private readonly runs = new Map<string, ExecResult | undefined>()

  private get container() {
    const container = this.ctx.container

    if (!container) throw new Error("the AgentSandbox class has no container")

    return container
  }

  /** Starts the container, on a `standard-1` (4 GiB: the agents and npx installs need more than the smaller instances). */
  async start() {
    const container = this.container

    if (container.running) return

    const image = container.images[IMAGE]

    if (!image) throw new Error(`no ${IMAGE} image (images: ${Object.keys(container.images).join(", ")})`)

    container.start({ image, instance: "standard-1", enableInternet: true, entrypoint: ["sleep", "infinity"] })
    await container.setInactivityTimeout(IDLE_MS)
  }

  /**
   * Starts `argv` and answers its id at once: the command runs on after this call returns, and poll() reports it. The
   * runtime rejects with an Error (a failed exec, or the timeout's abort), which is the run's stderr.
   */
  async exec({ argv, cwd, env, timeoutMs }: ExecRequest) {
    await this.start()
    const id = crypto.randomUUID()
    const signal = AbortSignal.timeout(timeoutMs ?? 10 * 60_000)
    const decode = (bytes: ArrayBuffer) => new TextDecoder().decode(bytes)
    this.runs.set(id, undefined)
    void this.container
      .exec(argv, { ...(cwd ? { cwd } : {}), ...(env ? { env } : {}), signal })
      .then((process) => process.output())
      .then(
        (output): ExecResult => ({
          exitCode: output.exitCode,
          stdout: decode(output.stdout),
          stderr: decode(output.stderr),
          timedOut: false
        }),
        (error: Error): ExecResult => ({
          exitCode: -1,
          stdout: "",
          stderr: error.message,
          timedOut: signal.aborted
        })
      )
      .then((result) => {
        this.runs.set(id, result)
      })

    return { id }
  }

  poll(id: string) {
    if (!this.runs.has(id)) return undefined

    const run = this.runs.get(id)

    return run ? { done: true, ...run } : { done: false }
  }

  async read(path: string) {
    await this.start()

    try {
      return await (await new Files(this.container).readFile(path)).text()
    } catch (error) {
      if (SandboxFileError.is(error) && error.code === "ENOENT") return undefined

      throw error
    }
  }

  async write(path: string, content: string) {
    await this.start()
    await new Files(this.container).writeFile(path, content)
  }

  async destroy() {
    if (this.container.running) await this.container.destroy()

    this.runs.clear()
  }
}

const authorized = (request: Request, token: string) => {
  const given = new TextEncoder().encode(request.headers.get("authorization") ?? "")
  const expected = new TextEncoder().encode(`Bearer ${token}`)

  return given.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(given, expected)
}

export default {
  async fetch(request, env) {
    if (!authorized(request, env.TOKEN)) return new Response("Unauthorized", { status: 401 })

    const url = new URL(request.url)
    const [, root, name, action, id] = url.pathname.split("/")

    if (root !== "sandboxes" || !name) return new Response("Not found", { status: 404 })

    const sandbox = env.SANDBOX.getByName(name)
    const route = `${request.method} ${action ?? ""}${id ? "/:id" : ""}`

    switch (route) {
      case "POST ":
        await sandbox.start()

        return new Response(null, { status: 204 })
      case "DELETE ":
        await sandbox.destroy()

        return new Response(null, { status: 204 })
      case "POST exec":
        return Response.json(await sandbox.exec(await request.json<ExecRequest>()))
      case "GET exec/:id": {
        const run = await sandbox.poll(id ?? "")

        return run ? Response.json(run) : new Response("No such command", { status: 404 })
      }

      case "GET file": {
        const content = await sandbox.read(url.searchParams.get("path") ?? "")

        return content === undefined ? new Response("No such file", { status: 404 }) : new Response(content)
      }

      case "PUT file":
        await sandbox.write(url.searchParams.get("path") ?? "", await request.text())

        return new Response(null, { status: 204 })
      default:
        return new Response("Not found", { status: 404 })
    }
  }
} satisfies ExportedHandler<Cloudflare.Env>
