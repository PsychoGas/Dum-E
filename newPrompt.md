# Dum-E Brain/Body Integration Prompt

You are working on the existing project at:

```text
/home/psycho/projects/Dum-E
```

Your task is to integrate this application directly with the OpenClaw agent named Dum-E.

Do not redesign the project from scratch. Do not replace its persistence layer, rebuild every API, or start unrelated integrations.

## Core Product Model

There must be only one Dum-E:

```text
OpenClaw agent "main" = brain
Existing Dum-E web app = body and visual interface
OpenClaw workspace memory = canonical memory
App data = structured life-management state available to the brain
```

The application must not implement a separate AI assistant, separate personality, fake memory, or duplicate reasoning layer.

The finished experience should feel like Akash is looking inside Dum-E:

- Whether Dum-E is online
- What Dum-E remembers
- Recent memory changes
- Current conversations and activity
- Tasks, placements, goals, habits, and other structured state
- Pending captures and actions
- What Dum-E recently did
- What needs Akash's attention
- A way to ask Dum-E something from the dashboard
- A way to tell Dum-E to remember or forget something
- Changes made through chat appearing in the app
- Changes made in the app becoming available to Dum-E

## Explicitly Out of Scope

Do not work on:

- AgentMail
- Email ingestion
- Todoist
- Google Calendar
- Browser automation
- Graphiti or Neo4j
- Placement email parsing
- Portal monitoring
- Voice
- A complete persistence rewrite
- A complete frontend redesign
- New life-management modules unrelated to integration

Preserve all existing app features and existing data.

## Actual Local OpenClaw Environment

The installed OpenClaw version is currently:

```text
OpenClaw 2026.7.1-2
```

The gateway is:

```text
ws://127.0.0.1:18789
```

It is a WebSocket gateway, not a normal HTTP REST server.

The current app incorrectly assumes placeholder routes such as:

```text
/api/command
/api/sync
```

Do not continue using guessed HTTP endpoints.

Use supported OpenClaw interfaces discovered from the installed CLI and local documentation.

Useful supported commands include:

```text
openclaw status --json
openclaw health
openclaw gateway call <method> --json
openclaw agent --agent main --message "..." --json
openclaw sessions --agent main --json
openclaw transcripts ...
openclaw memory status --json
openclaw memory search --query "..." --json
openclaw memory index
openclaw mcp ...
```

Inspect command help and supported gateway methods before implementing.

Do not assume an interface exists merely because it appears convenient.

## Canonical Memory

Dum-E's real memory lives in:

```text
/home/psycho/.openclaw/workspace/memory/MEMORY.md
/home/psycho/.openclaw/workspace/memory/YYYY-MM-DD.md
```

`MEMORY.md` contains curated long-term memory.

Date-named files contain daily memory and recent context.

OpenClaw's `memory-core` plugin indexes these files and provides semantic retrieval.

The app's existing `memoryNodes` and `memoryEdges` are currently prototype data. They must not compete with OpenClaw memory as a second source of truth.

Ignore files such as `agentmail-inbox.md` for this task. Initially allow only:

- `memory/MEMORY.md`
- Files matching `memory/YYYY-MM-DD.md`

Do not expose arbitrary files from the OpenClaw workspace.

## Implementation Goal

Build a thin, bidirectional integration layer between the existing app and OpenClaw.

The integration should have four parts:

1. OpenClaw adapter in the app backend
2. Memory projection and visualization
3. Dashboard-to-Dum-E communication
4. Dum-E-to-dashboard tools through MCP

## Part 1: OpenClaw Adapter

Replace the existing placeholder OpenClaw adapter with a real adapter module.

The rest of the app must communicate through this adapter instead of spawning arbitrary commands throughout the codebase.

Suggested interface:

```text
getStatus()
getHealth()
getAgentInfo()
listSessions()
getRecentActivity()
runAgentTurn(message, options)
getMemoryStatus()
searchMemory(query, options)
listMemoryDocuments()
readMemoryDocument(path)
reindexMemory()
getUsageSummary()
```

Implementation rules:

- Prefer supported Gateway RPC or an official local OpenClaw API when available.
- A carefully wrapped CLI adapter is acceptable for the first working version.
- Never use `shell: true`.
- Pass arguments as arrays to `spawn` or `execFile`.
- Add timeouts and cancellation.
- Parse `--json` output.
- Return typed results.
- Do not leak command output or tokens to the browser.
- Convert failures into useful structured errors.
- Report degraded state when OpenClaw is unavailable.
- Do not silently fall back to fake data.
- Keep all OpenClaw-specific logic isolated from React components.

Add backend endpoints such as:

```text
GET  /api/openclaw/status
GET  /api/openclaw/sessions
GET  /api/openclaw/activity
POST /api/openclaw/turn
GET  /api/openclaw/memory/status
GET  /api/openclaw/memory/documents
GET  /api/openclaw/memory/document
GET  /api/openclaw/memory/search
POST /api/openclaw/memory/reindex
```

Exact naming may change, but keep the API focused and typed.

## Part 2: Dashboard-to-Dum-E Communication

Replace the existing fake "Send command" behavior with a real agent turn.

Use a dedicated persistent dashboard session, for example:

```text
agent:main:dume-dashboard
```

A dashboard message should invoke the main OpenClaw agent without delivering the response to an external messaging channel.

Equivalent CLI behavior:

```bash
openclaw agent \
  --agent main \
  --session-key agent:main:dume-dashboard \
  --message "<user message>" \
  --json
```

Verify the supported session-key behavior before relying on it.

The dashboard should show:

- Akash's message
- Dum-E's response
- Timestamp
- Success, running, or failed state
- Session identity
- Optional tool/activity summary when OpenClaw exposes it safely

This is not a separate chatbot. It is another window into the same OpenClaw agent.

Use a simple request lifecycle:

```text
queued -> running -> completed / failed
```

Prevent duplicate submissions.

Do not allow a browser refresh to accidentally resend a turn.

Do not use an external delivery channel.

## Part 3: Memory Sync and Visualization

OpenClaw workspace memory is authoritative.

The app should project that memory into a visual model without becoming the owner of it.

Implement a memory projection service that:

1. Reads only the allowlisted memory files.
2. Parses Markdown headings and list entries.
3. Records source path and line information.
4. Produces stable display IDs derived from source and content.
5. Marks entries as long-term or daily memory.
6. Preserves dates and headings.
7. Refreshes when files change.
8. Uses OpenClaw memory search for semantic retrieval.
9. Never invents relationships not supported by source data.

Suggested visual memory entry:

```text
id
sourceType: long-term | daily
sourcePath
sourceLine
date
section
content
tags
contentHash
lastModifiedAt
```

The memory screen should provide:

- Long-term memory view
- Daily memory timeline
- Search powered by `openclaw memory search`
- Source citations
- Memory index health
- Last indexed time
- File and entry counts
- A selected-memory detail panel
- Optional graph visualization based only on explicit links, shared tags, or source sections
- Clear indication of what is source data versus an inferred visual grouping

Do not represent decorative graph edges as factual relationships.

Do not duplicate all memory content into `data/store.json`.

A short-lived in-memory cache or derived projection cache is acceptable, but it must be rebuildable from the canonical files.

## Memory Write Flow

The browser must not directly edit canonical memory files.

When Akash clicks "Remember this," send a real Dum-E agent turn such as:

```text
Akash explicitly asked you to remember the following information.
Evaluate it according to the workspace memory rules.
Update the appropriate daily or long-term memory file.
Preserve existing content and avoid duplicates.

Information:
<content>
```

Dum-E remains responsible for deciding whether the information belongs in daily memory or curated long-term memory.

After the turn completes:

1. Reindex memory if necessary.
2. Refresh the memory projection.
3. Show the resulting memory entry or relevant search result.
4. Display the source citation.
5. Report clearly if no memory change was made.

For "Forget this" or memory correction:

- Require explicit confirmation in the UI.
- Send the request to Dum-E.
- Let Dum-E apply the workspace privacy and memory rules.
- Refresh and verify the result.
- Never silently delete a memory file or unrelated entry.

For existing prototype `memoryNodes`:

- Do not automatically copy them into canonical memory.
- Display them temporarily as "legacy app memory" if needed.
- Provide a deliberate reconciliation action that asks Dum-E to review and import useful entries.
- Avoid duplicates.

## Part 4: Dum-E Access to App State

Dum-E must be able to inspect and update the structured data already managed by the app.

Implement a small local MCP server for the Dum-E app, or another officially supported OpenClaw tool interface if inspection shows a better supported option.

Prefer MCP because the installed OpenClaw version supports managed MCP servers.

The MCP server should expose narrow, typed tools such as:

```text
dume_get_overview
dume_search_app
dume_list_tasks
dume_create_task
dume_update_task
dume_list_applications
dume_get_application
dume_create_application
dume_update_application
dume_list_goals
dume_create_capture
dume_list_unresolved_captures
dume_get_pending_approvals
dume_record_activity
```

Do not expose one unrestricted "write the whole store" tool.

Tool requirements:

- Validate every argument.
- Return concise structured JSON.
- Preserve existing IDs.
- Use existing backend/service functions instead of duplicating logic.
- Record mutations in the app audit log.
- Never expose secrets.
- Never allow arbitrary file access.
- Never allow arbitrary shell execution.
- Keep destructive or external actions outside this task.
- Make tool descriptions explicit enough that Dum-E knows when to use them.

Register the MCP server with OpenClaw using supported commands such as:

```text
openclaw mcp add
openclaw mcp probe
openclaw mcp list
```

Inspect the exact CLI options first.

Preserve existing OpenClaw configuration. Do not overwrite the whole MCP configuration.

After registration:

- Probe the server.
- Confirm OpenClaw can see the tools.
- Run a safe test agent turn asking Dum-E to list app tasks.
- Run a safe test asking Dum-E to create a clearly marked synthetic capture.
- Remove the synthetic record afterward using a safe application-level operation.
- Do not test external messaging.

## Bidirectional Sync Model

Use this model:

```text
Chat/dashboard request
    -> OpenClaw agent turn
    -> Dum-E uses app MCP tools
    -> app state changes
    -> frontend refreshes and displays the change

Dashboard mutation
    -> app backend updates app state
    -> audit/activity event is recorded
    -> Dum-E can retrieve the new state through MCP

Memory request
    -> OpenClaw agent turn
    -> Dum-E updates canonical memory files
    -> OpenClaw memory index refreshes
    -> app memory projection refreshes
```

Do not push full app snapshots into a model context.

Dum-E should retrieve focused state through tools when needed.

## Visual Body Requirements

Keep the existing visual design and views, but make Dum-E visibly present throughout the app.

Add a persistent status area showing:

- Dum-E online, offline, or degraded
- Gateway status
- Main agent identity
- Current model when safely available
- Last activity time
- Memory index state
- Current dashboard session
- Running agent turn, if any

Update the overview to show:

- Dum-E status
- Recent agent activity
- Recent memory changes
- Unresolved captures
- Pending app actions
- Important structured state already available in the app

The memory page should become the primary visual window into Dum-E's real memory.

The bridge page should become an integration diagnostics page rather than a fake event injector.

It should show:

- Gateway health
- Agent status
- MCP connection status
- Memory index status
- Recent dashboard turns
- Recent tool calls when available
- Last error
- Manual refresh/reconnect controls

Hide or remove development-only fake inbound event controls from the normal interface.

## Real-Time Updates

Use lightweight polling initially unless the supported Gateway interface provides a reliable event subscription.

Suggested polling intervals:

- Status: 15-30 seconds
- Active turn: 1-2 seconds while running
- Memory projection: refresh after agent turns and on file changes
- App structured data: refresh after successful mutations

Do not create aggressive polling against session transcripts or memory search.

If practical, use Server-Sent Events from the app backend to the frontend for:

- Agent turn state
- App mutations
- Memory refresh
- Connector status

Do not block the initial integration on full real-time streaming.

## Security and Privacy

- Keep the app and Gateway on loopback.
- Never send workspace files to the browser except allowlisted memory content.
- Prevent path traversal in memory document endpoints.
- Do not return environment variables or gateway tokens.
- Do not log private memory content unnecessarily.
- Do not expose raw session transcripts by default.
- Show transcript summaries only when requested.
- Require confirmation before forget or correction operations.
- Do not modify `SOUL.md`, `IDENTITY.md`, `USER.md`, or `AGENTS.md` as part of ordinary memory editing.
- Do not touch AgentMail files or integrations.

## Tests

Add tests for:

1. OpenClaw status parsing.
2. Graceful behavior when the Gateway is unavailable.
3. Agent turn argument escaping.
4. Agent turn timeout handling.
5. Stable dashboard session usage.
6. Memory path allowlisting.
7. Path traversal rejection.
8. Long-term memory parsing.
9. Daily memory parsing.
10. Memory search result citation mapping.
11. Memory projection refresh after file changes.
12. No canonical memory file writes from browser APIs.
13. MCP tool input validation.
14. MCP task listing.
15. MCP task creation using synthetic data.
16. No unrestricted full-store MCP mutation.
17. No external message delivery during tests.
18. Existing application data remains intact.

## Acceptance Criteria

The integration is complete when:

- The app accurately reports whether Dum-E is online.
- The fake `/api/command` and `/api/sync` assumptions are gone.
- Akash can send a message from the dashboard and receive a real response from the main OpenClaw agent.
- Dashboard messages use a stable OpenClaw session.
- Dum-E can read the app's structured state through MCP tools.
- Dum-E can safely create or update app entities through focused tools.
- A task or capture created by Dum-E appears in the app.
- The memory page displays canonical OpenClaw long-term and daily memory.
- Memory search uses OpenClaw's real memory index.
- Every displayed memory result links back to its source file and line.
- "Remember this" routes through Dum-E rather than writing files directly.
- Memory changes become visible after the agent turn.
- The app does not maintain a competing canonical memory store.
- AgentMail and unrelated integrations remain untouched.
- Existing project data remains intact.
- Type checks, tests, and production build pass.

## Documentation

Create:

```text
docs/openclaw-body-integration.md
docs/memory-sync.md
docs/dume-mcp-tools.md
```

Document:

- The brain/body ownership model
- How dashboard agent turns work
- How the dashboard session is selected
- How canonical memory is projected
- How remember and forget requests work
- How Dum-E accesses app data through MCP
- How to probe and debug the integration
- What remains intentionally out of scope

## Final Handoff

Report:

1. Existing architecture preserved
2. OpenClaw adapter implemented
3. Placeholder integration removed
4. Dashboard session used
5. Memory sources visualized
6. MCP tools exposed
7. OpenClaw MCP registration and probe result
8. Safe end-to-end tests performed
9. Files changed
10. Tests and build results
11. Remaining limitations

Do not claim success based only on mocked responses. Verify the integration against the locally running OpenClaw agent.
