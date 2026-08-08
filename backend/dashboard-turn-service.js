import { randomUUID } from 'node:crypto';

export function publicTurn(turn) {
  return {
    id: turn.id,
    state: turn.state,
    sessionKey: turn.sessionKey,
    message: turn.message,
    response: turn.response,
    createdAt: turn.createdAt,
    startedAt: turn.startedAt,
    completedAt: turn.completedAt,
    model: turn.model,
    provider: turn.provider,
    durationMs: turn.durationMs,
    usage: turn.usage,
    error: turn.error,
    kind: turn.kind,
  };
}

export function createDashboardTurnService({ readStore, updateStore, adapter, onMemoryChange = async () => {}, schedule = setImmediate }) {
  async function updateTurn(id, patch) {
    return updateStore((store) => {
      const existing = (store.dashboardTurns || []).find((item) => item.id === id);
      if (!existing) throw Object.assign(new Error('Dashboard turn not found'), { code: 'NOT_FOUND' });
      const next = { ...existing, ...patch };
      return { store: { ...store, dashboardTurns: store.dashboardTurns.map((item) => item.id === id ? next : item) }, result: next };
    });
  }

  return {
    async list() {
      const store = await readStore();
      return (store.dashboardTurns || []).map(publicTurn);
    },

    async get(id) {
      const store = await readStore();
      const turn = (store.dashboardTurns || []).find((item) => item.id === id);
      if (!turn) throw Object.assign(new Error('Dashboard turn not found'), { code: 'NOT_FOUND' });
      return publicTurn(turn);
    },

    async recoverInterrupted() {
      const store = await readStore();
      if (!(store.dashboardTurns || []).some((turn) => turn.state === 'queued' || turn.state === 'running')) return false;
      const completedAt = new Date().toISOString();
      await updateStore((current) => ({
        ...current,
        dashboardTurns: (current.dashboardTurns || []).map((turn) => ['queued', 'running'].includes(turn.state) ? {
          ...turn,
          state: 'failed',
          completedAt,
          error: { code: 'SERVER_RESTARTED', message: 'Dum-E restarted before this turn completed.' },
        } : turn),
      }));
      return true;
    },

    async start(input) {
      const message = String(input?.message || '').trim();
      if (!message || message.length > 12_000) throw Object.assign(new Error('Message must contain 1-12000 characters'), { code: 'VALIDATION_ERROR' });
      const idempotencyKey = String(input?.idempotencyKey || '').trim();
      const selection = await updateStore((store) => {
        const existing = idempotencyKey ? (store.dashboardTurns || []).find((item) => item.idempotencyKey === idempotencyKey) : null;
        if (existing) return { store, result: { turn: existing, created: false } };
        if ((store.dashboardTurns || []).some((item) => item.state === 'queued' || item.state === 'running')) throw Object.assign(new Error('A Dum-E dashboard turn is already running'), { code: 'TURN_IN_PROGRESS', statusCode: 409 });
        const created = {
          id: randomUUID(),
          idempotencyKey: idempotencyKey || undefined,
          state: 'queued',
          sessionKey: adapter.dashboardSessionKey,
          message,
          kind: input?.kind || 'chat',
          createdAt: new Date().toISOString(),
        };
        return { store: { ...store, dashboardTurns: [created, ...(store.dashboardTurns || [])].slice(0, 50) }, result: { turn: created, created: true } };
      });
      if (!selection.created) return publicTurn(selection.turn);

      schedule(async () => {
        try {
          await updateTurn(selection.turn.id, { state: 'running', startedAt: new Date().toISOString() });
          const result = await adapter.runAgentTurn(message);
          await updateTurn(selection.turn.id, {
            state: 'completed', response: result.response, completedAt: result.completedAt, model: result.model,
            provider: result.provider, durationMs: result.durationMs, usage: result.usage,
          });
          if (selection.turn.kind === 'remember' || selection.turn.kind === 'forget') await onMemoryChange();
        } catch (error) {
          await updateTurn(selection.turn.id, {
            state: 'failed', completedAt: new Date().toISOString(),
            error: { code: error?.code || 'OPENCLAW_ERROR', message: error instanceof Error ? error.message : 'Dum-E turn failed' },
          }).catch(() => undefined);
        }
      });
      return publicTurn(selection.turn);
    },
  };
}
