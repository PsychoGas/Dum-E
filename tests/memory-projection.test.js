import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { isAllowedMemoryPath, MemoryProjectionService, normalizeMemorySearchResult, parseMemoryMarkdown } from '../backend/memory-projection.js';

test('memory allowlist accepts only canonical long-term and daily files', () => {
  assert.equal(isAllowedMemoryPath('MEMORY.md'), true);
  assert.equal(isAllowedMemoryPath('2026-08-04.md'), true);
  assert.equal(isAllowedMemoryPath('agentmail-inbox.md'), false);
  assert.equal(isAllowedMemoryPath('../MEMORY.md'), false);
  assert.equal(isAllowedMemoryPath('memory/MEMORY.md'), false);
});

test('parses long-term memory with stable source citations', () => {
  const entries = parseMemoryMarkdown('# Preferences\n- Keep replies concise #style\n', 'MEMORY.md', '2026-08-04T00:00:00.000Z');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceType, 'long-term');
  assert.equal(entries[0].sourceLine, 2);
  assert.equal(entries[0].section, 'Preferences');
  assert.deepEqual(entries[0].tags, ['style']);
});

test('parses daily memory and preserves its date', () => {
  const entries = parseMemoryMarkdown('## Events\nA useful event happened.\n', '2026-08-04.md', '2026-08-04T00:00:00.000Z');
  assert.equal(entries[0].sourceType, 'daily');
  assert.equal(entries[0].date, '2026-08-04');
  assert.equal(entries[0].sourceLine, 2);
});

test('projection excludes non-allowlisted files and refreshes after changes', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dume-memory-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'MEMORY.md'), '# Facts\n- First fact\n');
  await fs.writeFile(path.join(root, '2026-08-04.md'), '# Today\n- Daily fact\n');
  await fs.writeFile(path.join(root, 'agentmail-inbox.md'), '# Secret\n- Must stay excluded\n');
  const service = new MemoryProjectionService({ root });
  const first = await service.getProjection();
  assert.equal(first.fileCount, 2);
  assert.equal(first.entryCount, 2);
  await new Promise((resolve) => setTimeout(resolve, 10));
  await fs.appendFile(path.join(root, 'MEMORY.md'), '- Second fact\n');
  const second = await service.getProjection();
  assert.equal(second.entryCount, 3);
});

test('memory search citations map only to allowlisted sources', () => {
  assert.deepEqual(normalizeMemorySearchResult({ path: 'memory/MEMORY.md', startLine: 4, endLine: 5, snippet: 'match', score: 0.9 }), {
    id: 'MEMORY.md:4', sourcePath: 'MEMORY.md', sourceLine: 4, endLine: 5, score: 0.9, snippet: 'match',
  });
  assert.equal(normalizeMemorySearchResult({ path: 'memory/agentmail-inbox.md', snippet: 'private' }), null);
});

test('canonical memory service exposes no write method', () => {
  const service = new MemoryProjectionService({ root: '/tmp' });
  assert.equal('writeDocument' in service, false);
  assert.equal('deleteDocument' in service, false);
});
