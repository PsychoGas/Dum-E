import assert from 'node:assert/strict';
import test from 'node:test';
import { createAppService } from '../backend/app-service.js';

function fixtureStore() {
  return {
    tasks: [{ id: 'task-1', title: 'Existing task', category: 'personal', status: 'todo', priority: 3 }],
    applications: [], memoryNodes: [], memoryEdges: [], captureItems: [], people: [], documents: [], journalEntries: [], habits: [], goals: [], subscriptions: [], watchlist: [], auditLog: [], openClawEvents: [], openClawReplies: [],
  };
}

function serviceFixture() {
  let store = fixtureStore();
  const service = createAppService({
    readStore: async () => store,
    updateStore: async (mutator) => {
      const mutation = await mutator(store);
      store = mutation.store;
      return mutation.result;
    },
  });
  return { service, getStore: () => store };
}

test('MCP-facing task listing returns concise paginated state', async () => {
  const { service } = serviceFixture();
  const result = await service.listTasks({ limit: 10, offset: 0 });
  assert.equal(result.total, 1);
  assert.equal(result.items[0].id, 'task-1');
});

test('synthetic task creation validates and records server-side audit', async () => {
  const { service, getStore } = serviceFixture();
  const task = await service.createTask({ id: '10000000-0000-4000-8000-000000000001', title: '[synthetic test] task', category: 'misc' });
  assert.equal(task.title, '[synthetic test] task');
  assert.equal(getStore().tasks.length, 2);
  assert.equal(getStore().auditLog[0].action, 'Created task');
});

test('task creation rejects invalid input', async () => {
  const { service } = serviceFixture();
  await assert.rejects(service.createTask({ title: '', category: 'invalid' }), (error) => error.code === 'VALIDATION_ERROR');
});

test('multiple roles at one company remain separate structured records', async () => {
  const { service, getStore } = serviceFixture();
  await service.createApplication({ company: 'Example Co', role: 'Backend Engineer', status: 'Applied' });
  await service.createApplication({ company: 'Example Co', role: 'Data Engineer', status: 'Applied' });
  assert.equal(getStore().applications.length, 2);
});

test('application status updates append trustworthy history', async () => {
  const { service, getStore } = serviceFixture();
  const app = await service.createApplication({ company: 'Example Co', role: 'Engineer', status: 'Applied' });
  await service.updateApplication(app.id, { status: 'Interview R1' });
  assert.equal(getStore().applications[0].statusHistory.length, 2);
  assert.equal(getStore().applications[0].statusHistory[1].status, 'Interview R1');
});

test('capture creation is focused and preserves existing app data', async () => {
  const { service, getStore } = serviceFixture();
  await service.createCapture({ id: '10000000-0000-4000-8000-000000000002', content: '[synthetic test] capture', source: 'text' });
  assert.equal(getStore().captureItems.length, 1);
  assert.equal(getStore().tasks[0].title, 'Existing task');
});

test('secondary modules use focused validated mutations', async () => {
  const { service, getStore } = serviceFixture();
  await service.createPerson({ name: 'A Contact', tag: 'mentor' });
  await service.createDocument({ title: 'Resume', type: 'resume' });
  await service.createJournalEntry({ content: 'A private reflection.' });
  await service.createHabit({ name: 'Read', cadence: 'daily' });
  await service.createGoal({ title: 'Ship Mark III', timeframe: 'week', description: 'Finish safely.' });
  await service.createSubscription({ name: 'Music', amount: 10, cycle: 'monthly' });
  await service.createWatchlistItem({ title: 'Systems paper', type: 'paper' });
  const store = getStore();
  assert.deepEqual(
    [store.people.length, store.documents.length, store.journalEntries.length, store.habits.length, store.goals.length, store.subscriptions.length, store.watchlist.length],
    [1, 1, 1, 1, 1, 1, 1],
  );
  assert.equal(store.tasks[0].title, 'Existing task');
  assert.equal(store.auditLog.length, 7);
});

test('secondary mutations reject malformed values', async () => {
  const { service } = serviceFixture();
  await assert.rejects(service.createSubscription({ name: 'Bad', amount: -1, cycle: 'monthly' }), (error) => error.code === 'VALIDATION_ERROR');
  await assert.rejects(service.createWatchlistItem({ title: 'Bad', type: 'podcast' }), (error) => error.code === 'VALIDATION_ERROR');
});
