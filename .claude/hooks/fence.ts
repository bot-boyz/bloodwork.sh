// PreToolUse hook on Bash: refuses commands that get around the pre-commit fence (.githooks/pre-commit), since an agent
// that skips the hook ships what the hook exists to stop. Exit code 2 blocks the call and tells the agent why.
const { tool_input } = (await Bun.stdin.json()) as { tool_input?: { command?: string } }
const command = tool_input?.command ?? ""

const BYPASS = [
  { pattern: /\bgit\b[^\n|;&]*\s--no-verify\b/, what: "`--no-verify` skips the pre-commit fence" },
  {
    pattern: /\bgit\b[^\n|;&]*\bcommit\b[^\n|;&]*\s-[a-zA-Z]*n[a-zA-Z]*\b/,
    what: "`git commit -n` skips the pre-commit fence"
  },
  {
    pattern: /\bgit\b[^\n|;&]*\bconfig\b[^\n|;&]*\bcore\.hooksPath\b(?!\s+\.githooks\b)/,
    what: "changing `core.hooksPath` turns the pre-commit fence off"
  }
]

const hit = BYPASS.find(({ pattern }) => pattern.test(command))
if (hit) {
  console.error(
    `${hit.what}. The fence is lint, the escape ledger and the typecheck. Fix: run \`bun run check && bun run typecheck\` and fix what fails, then commit normally.`
  )
  process.exit(2)
}
