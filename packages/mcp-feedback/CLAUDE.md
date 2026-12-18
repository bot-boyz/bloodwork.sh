# mcp-feedback

`submit_feedback`, on the MCP server: an agent's feedback on the tools as one row in the `feedback` table (`migrations/`), with the server and the client's clientInfo; nothing goes back to the user.

- `addFeedbackTool(server, sql)` registers it on a plain `addTool` server, writing through the Effect `SqlClient` it is given (bloodwork: a D1 client of its `FEEDBACK` binding).
- The Worker's `FEEDBACK` binding is `feedbackDatabase` (`mcp-feedback/binding`): the stack's own `Feedback` database (a local one under `alchemy dev`).
