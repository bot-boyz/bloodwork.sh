// spawnOwned: long-lived processes (stacks, dev servers, tunnels) that never outlive the e2e that started them.
import { type ChildProcess, spawn, type SpawnOptions } from "node:child_process"

// Each process group spawnOwned started, with its watchdog.
const owned = new Map<number, ChildProcess>()

let hooked = false

/** Stops every owned group and its watchdog; a group that already stopped throws, which is ignored. */
const stopOwned = () => {
  for (const [group, watchdog] of owned) {
    watchdog.kill()

    try {
      process.kill(-group, "SIGTERM")
    } catch {}
  }
}

// $1 is this process, $2 the group: once this process is gone, while the group isn't, stop the group.
const WATCHDOG = `while kill -0 "$1" 2>/dev/null && kill -0 -"$2" 2>/dev/null; do sleep 1; done
kill -0 "$1" 2>/dev/null || kill -TERM -"$2" 2>/dev/null`

/**
 * `spawn` for anything long-lived (a stack, a dev server, a tunnel), which must never outlive the e2e that started
 * it. The child leads its own process group, so a terminal's Ctrl+C reaches only this process, and the group gets
 * SIGTERM when this process exits by any path: a return, `process.exit`, an uncaught error, SIGINT, SIGTERM or SIGHUP.
 * A watchdog sends it if this process is killed outright (SIGKILL, which no handler sees), and quits once the group is
 * gone. Stopping the group earlier (`process.kill(-child.pid, "SIGTERM")`) is fine.
 */
export const spawnOwned = (command: string, args: ReadonlyArray<string>, options: SpawnOptions = {}) => {
  const child = spawn(command, args, { ...options, detached: true })

  if (child.pid === undefined) return child

  if (!hooked) {
    hooked = true
    process.on("exit", stopOwned)

    for (const [signal, number] of [
      ["SIGHUP", 1],
      ["SIGINT", 2],
      ["SIGTERM", 15]
    ] as const)
      process.once(signal, () => process.exit(128 + number))
  }

  const watchdog = spawn("sh", ["-c", WATCHDOG, "watchdog", String(process.pid), String(child.pid)], {
    detached: true,
    stdio: "ignore"
  })

  watchdog.unref()
  owned.set(child.pid, watchdog)

  return child
}
