import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OpenClawAdapter } from '../backend/openclaw-adapter.js';
import { runProcess } from '../backend/process-runner.js';

async function mockCli(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dume-openclaw-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const script = path.join(directory, 'mock-openclaw.mjs');
  await fs.writeFile(script, `
const args = process.argv.slice(2);
if (args.includes('hang')) setTimeout(() => {}, 60_000);
else if (args[0] === 'status') console.log(JSON.stringify({runtimeVersion:'test-version',gateway:{reachable:true,url:'ws://127.0.0.1:18789',mode:'local'},agents:{agents:[{id:'main',workspaceDir:'/tmp/workspace'}]},sessions:{count:1,defaults:{model:'test-model'},recent:[{updatedAt:Date.now(),model:'test-model',runtime:'test-runtime'}]}}));
else if (args[0] === 'health') console.log('Gateway event loop: ok');
else if (args[0] === 'agents') console.log(JSON.stringify([{id:'main',identityName:'Dum-E',workspace:'/tmp/workspace',model:'test-model',isDefault:true}]));
else if (args[0] === 'sessions') console.log(JSON.stringify({count:1,totalCount:1,sessions:[{key:'agent:main:dume-dashboard',sessionId:'session-1',status:'done',updatedAt:Date.now(),model:'test-model',modelProvider:'test-provider',totalTokens:10,contextTokens:100}]}));
else if (args[0] === 'memory' && args[1] === 'status') console.log(JSON.stringify([{agentId:'main',status:{backend:'builtin',files:2,chunks:4,dirty:false,provider:'test',model:'embed',fts:{enabled:true},vector:{enabled:true}}}]));
else if (args[0] === 'memory' && args[1] === 'search') console.log(JSON.stringify({results:[{path:'memory/MEMORY.md',startLine:2,snippet:'fixture'}]}));
else if (args[0] === 'mcp') console.log('{}');
else if (args[0] === 'agent') {
  const message = args[args.indexOf('--message') + 1];
  const sessionKey = args[args.indexOf('--session-key') + 1];
  console.log(JSON.stringify({runId:'run-1',status:'ok',result:{payloads:[{text:message}],meta:{durationMs:2,agentMeta:{sessionId:'session-1',model:'test-model',provider:'test-provider',usage:{total:1}}},systemPromptReport:{sessionKey}}}));
} else process.exit(2);
`);
  return new OpenClawAdapter({ command: process.execPath, commandArgs: [script], defaultTimeoutMs: 2_000, dashboardSessionKey: 'agent:main:dume-dashboard' });
}

test('parses OpenClaw status without exposing raw output', async (t) => {
  const adapter = await mockCli(t);
  const status = await adapter.getStatus();
  assert.equal(status.state, 'online');
  assert.equal(status.agent.name, 'Dum-E');
  assert.equal(status.agent.model, 'test-model');
  assert.equal(status.gatewayUrl, 'ws://127.0.0.1:18789');
});

test('reports graceful offline state when OpenClaw is unavailable', async () => {
  const adapter = new OpenClawAdapter({ command: '/definitely/missing/openclaw', defaultTimeoutMs: 50 });
  const status = await adapter.getStatus();
  assert.equal(status.state, 'offline');
  assert.equal(status.reachable, false);
  assert.ok(status.error?.code);
});

test('agent turn preserves arguments and uses stable dashboard session', async (t) => {
  const adapter = await mockCli(t);
  const message = 'literal; $(do-not-execute) "quoted"\nsecond line';
  const result = await adapter.runAgentTurn(message, { processTimeoutMs: 2_000 });
  assert.equal(result.response, message);
  assert.equal(result.sessionKey, 'agent:main:dume-dashboard');
});

test('process runner enforces timeout', async () => {
  await assert.rejects(
    runProcess(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { timeoutMs: 40 }),
    (error) => error.code === 'TIMEOUT',
  );
});

test('adapter memory status and search use supported JSON surfaces', async (t) => {
  const adapter = await mockCli(t);
  const status = await adapter.getMemoryStatus();
  const search = await adapter.searchMemory('fixture');
  assert.equal(status.state, 'ready');
  assert.equal(status.files, 2);
  assert.equal(search.results[0].path, 'memory/MEMORY.md');
});
