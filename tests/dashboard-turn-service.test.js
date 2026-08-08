import assert from 'node:assert/strict';
import test from 'node:test';
import { createDashboardTurnService } from '../backend/dashboard-turn-service.js';

function fixture(initialTurns = []) {
  let store = { dashboardTurns: initialTurns };
  const scheduled = [];
  const service = createDashboardTurnService({
    readStore: async () => store,
    updateStore: async (mutator) => {
      const mutation = await mutator(store);
      store = mutation.store || mutation;
      return mutation.result;
    },
    adapter: {
      dashboardSessionKey: 'agent:main:dume-dashboard',
      runAgentTurn: async () => ({ response: 'ok', completedAt: new Date().toISOString(), model: 'test', provider: 'local', durationMs: 1 }),
    },
    schedule: (callback) => scheduled.push(callback),
  });
  return { service, scheduled, getStore: () => store };
}

test('dashboard turn idempotency survives persisted lookups', async () => {
  const { service, scheduled, getStore } = fixture();
  const first = await service.start({ message: 'hello', idempotencyKey: 'stable-key' });
  const repeated = await service.start({ message: 'hello', idempotencyKey: 'stable-key' });
  assert.equal(repeated.id, first.id);
  assert.equal(getStore().dashboardTurns.length, 1);
  assert.equal(scheduled.length, 1);
  await scheduled[0]();
  assert.equal(getStore().dashboardTurns[0].state, 'completed');
});

test('restart recovery marks interrupted turns failed without deleting history', async () => {
  const { service, getStore } = fixture([
    { id: 'turn-1', state: 'running', message: 'work', sessionKey: 'agent:main:dume-dashboard', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'turn-2', state: 'completed', message: 'done', sessionKey: 'agent:main:dume-dashboard', createdAt: '2026-01-01T00:00:00.000Z' },
  ]);
  assert.equal(await service.recoverInterrupted(), true);
  assert.equal(getStore().dashboardTurns[0].state, 'failed');
  assert.equal(getStore().dashboardTurns[0].error.code, 'SERVER_RESTARTED');
  assert.equal(getStore().dashboardTurns[1].state, 'completed');
});
