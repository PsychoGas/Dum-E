import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { migrateStore, StoreRepository } from '../backend/store-repository.js';

function legacyStore(applications = []) {
  return {
    tasks: [], applications, memoryNodes: [], memoryEdges: [], captureItems: [], people: [], documents: [], journalEntries: [],
    habits: [], goals: [], subscriptions: [], watchlist: [], auditLog: [], openClawEvents: [], openClawReplies: [],
  };
}

test('persistence migration keeps two roles at one company separate', () => {
  const migrated = migrateStore(legacyStore([
    { id: 'app-1', company: 'Example Co', role: 'Backend Engineer', status: 'Applied', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'app-2', company: 'Example Co', role: 'Data Engineer', status: 'Applied', updatedAt: '2026-01-02T00:00:00.000Z' },
  ]));
  assert.equal(migrated.applications.length, 2);
  assert.deepEqual(migrated.applications.map((item) => item.id).sort(), ['app-1', 'app-2']);
});

test('persistence migration merges only the same structured application identity', () => {
  const migrated = migrateStore(legacyStore([
    { id: 'app-1', company: 'Example Co', role: 'Backend Engineer', applicationCycle: '2026-campus', status: 'Applied', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'app-2', company: 'Example Co', role: 'Backend Engineer', applicationCycle: '2026-campus', status: 'Interview R1', updatedAt: '2026-01-02T00:00:00.000Z' },
  ]));
  assert.equal(migrated.applications.length, 1);
  assert.equal(migrated.applications[0].status, 'Interview R1');
});

test('malformed store is backed up and never overwritten with defaults', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dume-store-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  const backupDir = path.join(root, 'backups');
  const storeFile = path.join(dataDir, 'store.json');
  await fs.mkdir(dataDir);
  await fs.writeFile(storeFile, '{broken-json');
  const repository = new StoreRepository({ dataDir, backupDir, storeFile });
  await assert.rejects(repository.read(), (error) => error.code === 'STORE_CORRUPT');
  assert.equal(await fs.readFile(storeFile, 'utf8'), '{broken-json');
  const backups = await fs.readdir(backupDir);
  assert.equal(backups.length, 1);
  assert.equal(await fs.readFile(path.join(backupDir, backups[0]), 'utf8'), '{broken-json');
});

test('writes create a backup before replacing an existing valid store', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dume-store-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  const backupDir = path.join(root, 'backups');
  const storeFile = path.join(dataDir, 'store.json');
  await fs.mkdir(dataDir);
  const initial = migrateStore(legacyStore());
  await fs.writeFile(storeFile, JSON.stringify(initial));
  const repository = new StoreRepository({ dataDir, backupDir, storeFile });
  await repository.write({ ...initial, tasks: [{ id: 'task-1', title: 'Saved' }] });
  const backups = await fs.readdir(backupDir);
  assert.equal(backups.length, 1);
  assert.equal(JSON.parse(await fs.readFile(path.join(backupDir, backups[0]), 'utf8')).tasks.length, 0);
});
