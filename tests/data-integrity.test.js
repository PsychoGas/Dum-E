import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import test from 'node:test';

test('existing application data remains structurally intact', async () => {
  const store = JSON.parse(await fs.readFile(new URL('../data/store.json', import.meta.url), 'utf8'));
  const expectedCollections = ['tasks', 'applications', 'memoryNodes', 'memoryEdges', 'captureItems', 'people', 'documents', 'journalEntries', 'habits', 'goals', 'subscriptions', 'watchlist', 'auditLog', 'openClawEvents', 'openClawReplies'];
  for (const collection of expectedCollections) assert.ok(Array.isArray(store[collection]), `${collection} must remain an array`);
  assert.ok(store.tasks.length > 0);
  assert.ok(store.applications.length > 0);
});
