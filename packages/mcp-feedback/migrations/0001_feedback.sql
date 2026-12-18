-- What agents send through submit_feedback on the MCP server (packages/mcp-feedback); `server` names the MCP server it
-- came through.
CREATE TABLE feedback (
  -- "fb_" + 128 random bits.
  id TEXT PRIMARY KEY,
  -- ISO 8601, UTC.
  created_at TEXT NOT NULL,
  -- bloodwork
  server TEXT NOT NULL,
  -- bug | missing | confusing | idea | praise, or NULL when the agent didn't say.
  kind TEXT,
  -- The tool the feedback is about, as the agent named it, or NULL.
  tool TEXT,
  message TEXT NOT NULL,
  -- The MCP client's clientInfo, when it sent one (e.g. "claude-code" "2.1.316").
  client_name TEXT,
  client_version TEXT
);

CREATE INDEX feedback_by_time ON feedback (created_at);
