# OpenClaw Brain / Dum-E Body Integration

## Ownership Model

- OpenClaw agent `main`, named Dum-E, owns reasoning, personality, conversations, tool selection, and automation.
- OpenClaw workspace memory owns canonical long-term and daily memory.
- The Dum-E web application is the visual body and owns its structured life-management records.
- MCP gives Dum-E focused access to structured app state without pushing a full store snapshot into model context.

The dashboard does not run a separate model and does not synthesize a second personality.

## Local Surfaces

- Dum-E app: `http://127.0.0.1:8787`
- Vite development UI: `http://127.0.0.1:5173`
- OpenClaw gateway: discovered through the installed CLI; currently local WebSocket gateway `ws://127.0.0.1:18789`
- OpenClaw adapter: `backend/openclaw-adapter.js`
- Local MCP stdio server: `mcp/server.js`

The app server refuses non-loopback binding and Host headers. Browser mutations require an HttpOnly SameSite dashboard session plus a matching loopback Origin. MCP calls use a private bearer token, and AgentMail ingestion requires `DUME_WEBHOOK_TOKEN`. OpenClaw commands are executed with argument arrays, `shell: false`, output limits, and timeouts.

## Dashboard Agent Turns

Dashboard requests call:

```text
openclaw agent --agent main --session-key agent:main:dume-dashboard --message <message> --timeout <seconds> --json
```

The adapter never adds `--deliver`. The backend exposes a queued/running/completed/failed lifecycle at:

- `POST /api/openclaw/turn`
- `GET /api/openclaw/turns`
- `GET /api/openclaw/turns/:id`

The lifecycle is persisted in the versioned app store, prevents concurrent dashboard turns, and stores idempotency keys so duplicate submissions remain safe across restarts. Interrupted queued/running turns are marked failed during recovery. OpenClaw persists the actual conversation under the stable session key.

## Diagnostics

The app uses verified CLI surfaces rather than guessed HTTP routes:

- `openclaw status --json`
- `openclaw health`
- `openclaw agents list --json`
- `openclaw sessions --agent main --json`
- `openclaw memory status --agent main --json`
- `openclaw memory search --agent main --json`
- `openclaw mcp list --json`

The removed `/api/command` and `/api/sync` placeholders return HTTP 410 with migration guidance.

## Polling

- Normal status/app refresh: 15 seconds.
- Active dashboard turn: 1.5 seconds.
- Memory projection refreshes after remember/forget turns and explicit reindexing.

No transcript content is returned by default. Activity uses safe session metadata.

## Troubleshooting

```bash
openclaw status --json
openclaw health
openclaw mcp status --json
openclaw mcp probe dume-app --json
curl http://127.0.0.1:8787/api/openclaw/status
```

If the shell uses an older Node release, set `OPENCLAW_NODE_BIN` to a compatible Node `bin` directory. The adapter also discovers compatible NVM Node 22/24/25 installations automatically.

## Persistence

Structured state uses schema version 1 with Zod validation, serialized mutations, atomic replacement, and timestamped pre-write backups. Invalid files are preserved and copied to a corrupt-store backup before startup fails; they are never silently replaced with defaults. Whole-store HTTP writes are disabled.

## Intentionally Out Of Scope

Todoist, Calendar, browser automation, voice, Graphiti/Neo4j, and portal monitoring remain outside this local body hardening phase.
