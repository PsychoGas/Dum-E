import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

function fixtureApi(t) {
  const state = { tasks: [{ id: 'task-1', title: 'Fixture task', category: 'personal', status: 'todo', priority: 3 }], captures: [] };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    let payload;
    if (url.pathname === '/api/internal/mcp/tasks' && req.method === 'GET') payload = { total: state.tasks.length, count: state.tasks.length, offset: 0, items: state.tasks, hasMore: false };
    else if (url.pathname === '/api/internal/mcp/tasks' && req.method === 'POST') { payload = { id: body.id || crypto.randomUUID(), ...body }; state.tasks.push(payload); res.statusCode = 201; }
    else if (url.pathname === '/api/internal/mcp/captures' && req.method === 'POST') { payload = { id: body.id || crypto.randomUUID(), ...body, triage: 'unsorted' }; state.captures.push(payload); res.statusCode = 201; }
    else if (url.pathname === '/api/internal/mcp/overview') payload = { counts: { tasks: state.tasks.length } };
    else { res.statusCode = 404; payload = { error: 'Fixture route missing' }; }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(payload));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    t.after(() => server.close());
    resolve({ server, state, url: `http://127.0.0.1:${server.address().port}` });
  }));
}

test('MCP exposes narrow tools, validates input, and never exposes external send or whole-store mutation', async (t) => {
  const fixture = await fixtureApi(t);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve('mcp/server.js')],
    env: { ...process.env, DUME_APP_URL: fixture.url },
  });
  const client = new Client({ name: 'dume-test-client', version: '0.1.0' });
  t.after(async () => client.close());
  await client.connect(transport);
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name);
  assert.ok(names.includes('dume_list_tasks'));
  assert.ok(names.includes('dume_create_task'));
  assert.equal(names.some((name) => /send|delete|whole_store|write_store/.test(name)), false);

  const taskList = await client.callTool({ name: 'dume_list_tasks', arguments: { limit: 10, offset: 0 } });
  assert.equal(taskList.isError, undefined);
  assert.equal(taskList.structuredContent.total, 1);

  const invalid = await client.callTool({ name: 'dume_create_task', arguments: { title: '' } });
  assert.equal(invalid.isError, true);

  const created = await client.callTool({ name: 'dume_create_task', arguments: { id: '10000000-0000-4000-8000-000000000003', title: '[synthetic test] MCP task', category: 'misc', status: 'todo', priority: 1 } });
  assert.equal(created.isError, undefined);
  assert.equal(fixture.state.tasks.length, 2);
});
