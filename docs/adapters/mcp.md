# MCP server

Pranjal OS exposes a Model Context Protocol server so an AI assistant (Claude Desktop, Claude Code, or any MCP
client) can search listings and leads, read a lead, list tasks, ask for numbers, and make two safe writes.

- Endpoint: `POST /api/mcp` (Streamable HTTP, stateless, JSON responses).
- Auth: `Authorization: Bearer pos_...`, an API key from Settings, API keys.
- Identity: every call runs as the person who created the key. Their role, data scope and record visibility apply,
  exactly as in the app. If that person is deactivated, the key stops working for MCP.
- Scopes on the key decide which tools work: `leads:read` for lead tools and reports, `listings:read` for listing
  search, `leads:write` for the two write tools. The person's role must also allow the action.
- Privacy: tools never return phone numbers or email addresses.
- Audit: `get_lead`, `create_task` and `add_note` write an audit row with actor type `api_key`.
- Rate limit: the same per-key limit as REST v1 (`API_RATE_PER_MIN`, default 120).

## Tools

| Tool | Scope | What it does |
| --- | --- | --- |
| `search_listings` | listings:read | Plain-language listing search, up to 25 results |
| `search_leads` | leads:read | Plain-language lead search within the person's visibility |
| `get_lead` | leads:read | Lead requirement, stage, owner, open tasks, last 10 timeline entries |
| `list_my_tasks` | leads:read | The person's open tasks, soonest first |
| `ask_report` | leads:read | A question about numbers, answered with a custom report |
| `create_task` | leads:write | Adds a task for the person, optionally on a lead |
| `add_note` | leads:write | Adds a note to a lead's timeline |

## Connecting a client

Claude Code:

```
claude mcp add --transport http pranjal-os http://localhost:3000/api/mcp --header "Authorization: Bearer pos_xxx"
```

Any client that speaks Streamable HTTP works the same way: point it at `/api/mcp` and send the key as a bearer token.

## How plain-language queries work

Search and report text goes through the LLM adapter (`src/integrations/llm`). The model only fills a zod-validated
filter object or a custom-report definition picked from a fixed whitelist; it never writes SQL. Without
`LIVE_MODE=true` and `ANTHROPIC_API_KEY`, a deterministic offline parser answers instead, so everything works on
localhost and in tests with no network. Each interpretation is stored in `ai_outputs` with its prompt version.
