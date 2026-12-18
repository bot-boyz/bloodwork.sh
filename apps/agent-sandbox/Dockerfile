# The agents' sandbox: Node 22 and git, the two coding agents e2e/bloodwork-agents.ts drives, and sandbox-shim (from
# Cloudflare's sandbox image, which holds only it), which @cloudflare/sandbox's Files runs. The agents' API keys come
# per exec, never from the image.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl git \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g @anthropic-ai/claude-code@2.1.316 @openai/codex@0.166.0

COPY --from=docker.io/cloudflare/sandbox:1.0.3 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

ENTRYPOINT ["sleep", "infinity"]
