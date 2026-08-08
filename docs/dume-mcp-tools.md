# Dum-E App MCP Tools

## Purpose

The local `dume-app` MCP server lets OpenClaw agent `main` retrieve and update focused structured app state. It uses stdio and calls the authenticated loopback Dum-E application service. It cannot access arbitrary files, execute shell commands, send messages, delete personal data, or replace the whole store.

## Registered Server

```text
Name: dume-app
Command: /usr/bin/node /home/psycho/projects/Dum-E/mcp/server.js
Working directory: /home/psycho/projects/Dum-E
DUME_APP_URL: http://127.0.0.1:8787
```

Inspect and probe:

```bash
openclaw mcp status --json
openclaw mcp show dume-app --json
openclaw mcp probe dume-app --json
openclaw mcp reload
```

## Tools

- `dume_get_overview`
- `dume_search_app`
- `dume_list_tasks`
- `dume_create_task`
- `dume_update_task`
- `dume_list_applications`
- `dume_get_application`
- `dume_create_application`
- `dume_update_application`
- `dume_list_goals`
- `dume_create_capture`
- `dume_list_unresolved_captures`
- `dume_get_pending_approvals`
- `dume_record_activity`

All inputs are validated with Zod. Mutation tools call focused backend service operations and create factual server-side audit records. Application status changes append status history.

The app and stdio process share a private token from `data/.internal-token` (mode `0600`) unless `DUME_INTERNAL_TOKEN` is explicitly supplied. Requests to `/api/internal/mcp/*` without that bearer token are rejected.

## Tool Selection Guidance

- Use tasks only for clearly actionable work.
- Use captures when information should be preserved but its final structured destination is uncertain.
- Create an application only when both company and role are known.
- Update applications by ID so multiple roles at one company remain distinct.
- Never use `dume_record_activity` to claim an external action occurred unless it actually did.
- Canonical memory is not an MCP app-state tool; use OpenClaw memory tools and workspace rules.

## Safe Verification

The implementation was probed against the locally running OpenClaw installation. Read-only task listing succeeded through a real agent turn. A clearly marked synthetic capture was created through `dume_create_capture` and removed afterward through a guarded application-level cleanup route that refuses to remove non-synthetic records.
