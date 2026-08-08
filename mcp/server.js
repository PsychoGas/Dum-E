#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadOrCreateInternalToken } from '../backend/local-auth.js';

const baseUrl = process.env.DUME_APP_URL || 'http://127.0.0.1:8787';
const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const internalToken = process.env.DUME_INTERNAL_TOKEN || loadOrCreateInternalToken(path.join(projectRoot, 'data'));

async function callApp(path, init) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${internalToken}`, ...(init?.headers || {}) },
    ...init,
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({ error: 'Dum-E returned an invalid response' }));
  if (!response.ok) throw new Error(payload.error || `Dum-E request failed with ${response.status}`);
  return payload;
}

function result(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function toolError(error) {
  return {
    isError: true,
    content: [{ type: 'text', text: error instanceof Error ? error.message : 'Dum-E tool failed' }],
  };
}

const server = new McpServer({ name: 'dume-app-mcp-server', version: '0.1.0' });
const pagination = {
  limit: z.number().int().min(1).max(100).default(20).describe('Maximum records to return'),
  offset: z.number().int().min(0).default(0).describe('Number of records to skip'),
};

function register(name, config, handler) {
  server.registerTool(name, config, async (input) => {
    try {
      return result(await handler(input));
    } catch (error) {
      return toolError(error);
    }
  });
}

register('dume_get_overview', {
  title: 'Get Dum-E App Overview',
  description: 'Read a concise overview of Akash structured app state, including counts, priority tasks, active applications, and recent internal activity. Read-only.',
  inputSchema: {},
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, () => callApp('/api/internal/mcp/overview'));

register('dume_search_app', {
  title: 'Search Dum-E App',
  description: 'Search structured app data across tasks, placements, captures, people, documents, journal, habits, goals, subscriptions, and watchlist. Does not search canonical OpenClaw memory.',
  inputSchema: {
    query: z.string().min(1).max(300).describe('Text to search for'),
    limit: z.number().int().min(1).max(100).default(20),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ query, limit }) => callApp(`/api/internal/mcp/search?q=${encodeURIComponent(query)}&limit=${limit}`));

register('dume_list_tasks', {
  title: 'List Dum-E Tasks',
  description: 'List Akash tasks from the Dum-E app. Use focused filters instead of requesting the whole app store.',
  inputSchema: {
    status: z.enum(['todo', 'doing', 'done']).optional(),
    category: z.enum(['placements', 'gym', 'personal', 'misc']).optional(),
    ...pagination,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, (input) => callApp(`/api/internal/mcp/tasks?${new URLSearchParams(Object.entries(input).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]))}`));

register('dume_create_task', {
  title: 'Create Dum-E Task',
  description: 'Create one reversible internal task in the Dum-E app. Use when Akash explicitly asks Dum-E to create or remember an actionable task. This does not send anything externally.',
  inputSchema: {
    id: z.string().uuid().optional().describe('Optional stable idempotency ID'),
    title: z.string().min(1).max(300),
    category: z.enum(['placements', 'gym', 'personal', 'misc']).default('personal'),
    status: z.enum(['todo', 'doing', 'done']).default('todo'),
    priority: z.number().int().min(1).max(5).default(3),
    dueDate: z.string().max(50).optional(),
    notes: z.string().max(2000).optional(),
    linkedGoalId: z.string().max(100).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}, (input) => callApp('/api/internal/mcp/tasks', { method: 'POST', body: JSON.stringify(input) }));

register('dume_update_task', {
  title: 'Update Dum-E Task',
  description: 'Update one existing Dum-E task by ID. Reversible internal mutation only; cannot delete tasks.',
  inputSchema: {
    id: z.string().min(1),
    title: z.string().min(1).max(300).optional(),
    category: z.enum(['placements', 'gym', 'personal', 'misc']).optional(),
    status: z.enum(['todo', 'doing', 'done']).optional(),
    priority: z.number().int().min(1).max(5).optional(),
    dueDate: z.string().max(50).optional(),
    notes: z.string().max(2000).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ id, ...patch }) => callApp(`/api/internal/mcp/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));

register('dume_list_applications', {
  title: 'List Dum-E Applications',
  description: 'List placement and job applications from the Dum-E app, optionally filtered by status or company.',
  inputSchema: {
    status: z.string().max(100).optional(),
    company: z.string().max(200).optional(),
    ...pagination,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, (input) => callApp(`/api/internal/mcp/applications?${new URLSearchParams(Object.entries(input).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]))}`));

register('dume_get_application', {
  title: 'Get Dum-E Application',
  description: 'Get one placement application, including rounds and status history, by its app ID.',
  inputSchema: { id: z.string().min(1) },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ id }) => callApp(`/api/internal/mcp/applications/${encodeURIComponent(id)}`));

const applicationFields = {
  company: z.string().min(1).max(200),
  role: z.string().min(1).max(200),
  source: z.enum(['email-detected', 'manual', 'referral']).default('manual'),
  status: z.string().min(1).max(100).default('Applied'),
  deadline: z.string().max(50).optional(),
  dateApplied: z.string().max(50).optional(),
  portalUrl: z.string().url().max(2000).optional(),
  notes: z.string().max(5000).optional(),
};

register('dume_create_application', {
  title: 'Create Dum-E Application',
  description: 'Create one structured application record when Akash explicitly provides a company and role. Does not submit an external application.',
  inputSchema: { id: z.string().uuid().optional(), ...applicationFields },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}, (input) => callApp('/api/internal/mcp/applications', { method: 'POST', body: JSON.stringify(input) }));

register('dume_update_application', {
  title: 'Update Dum-E Application',
  description: 'Update one existing application by ID. Status changes are appended to application history. Does not submit or withdraw an external application.',
  inputSchema: {
    id: z.string().min(1),
    company: applicationFields.company.optional(),
    role: applicationFields.role.optional(),
    status: z.string().min(1).max(100).optional(),
    deadline: applicationFields.deadline,
    portalUrl: applicationFields.portalUrl,
    notes: applicationFields.notes,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ id, ...patch }) => callApp(`/api/internal/mcp/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));

register('dume_list_goals', {
  title: 'List Dum-E Goals',
  description: 'List Akash goals from the structured Dum-E app state.',
  inputSchema: pagination,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ limit, offset }) => callApp(`/api/internal/mcp/goals?limit=${limit}&offset=${offset}`));

register('dume_create_capture', {
  title: 'Create Dum-E Capture',
  description: 'Create one unresolved raw capture in the Dum-E inbox when information should be preserved but its final destination is uncertain. Does not write canonical OpenClaw memory.',
  inputSchema: {
    id: z.string().uuid().optional(),
    content: z.string().min(1).max(10000),
    source: z.enum(['voice', 'text', 'email']).default('text'),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}, (input) => callApp('/api/internal/mcp/captures', { method: 'POST', body: JSON.stringify(input) }));

register('dume_list_unresolved_captures', {
  title: 'List Unresolved Dum-E Captures',
  description: 'List unresolved quick-capture items awaiting Akash or Dum-E triage.',
  inputSchema: pagination,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ limit, offset }) => callApp(`/api/internal/mcp/captures?limit=${limit}&offset=${offset}`));

register('dume_get_pending_approvals', {
  title: 'Get Pending Dum-E Approvals',
  description: 'Read pending approval records. This tool cannot approve or execute actions.',
  inputSchema: pagination,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ limit, offset }) => callApp(`/api/internal/mcp/approvals?limit=${limit}&offset=${offset}`));

register('dume_record_activity', {
  title: 'Record Dum-E Internal Activity',
  description: 'Record a concise factual internal activity entry in the Dum-E audit surface. Never use this to claim an external action happened unless it actually did.',
  inputSchema: {
    action: z.string().min(1).max(300),
    reason: z.string().min(1).max(2000),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}, (input) => callApp('/api/internal/mcp/activity', { method: 'POST', body: JSON.stringify(input) }));

const transport = new StdioServerTransport();
await server.connect(transport);
