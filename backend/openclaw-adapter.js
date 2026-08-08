import { runJsonProcess, runProcess } from './process-runner.js';

const AGENT_ID = process.env.OPENCLAW_AGENT_ID || 'main';
const DASHBOARD_SESSION_KEY = process.env.OPENCLAW_DASHBOARD_SESSION_KEY || `agent:${AGENT_ID}:dume-dashboard`;

function structuredFailure(error, operation) {
  return {
    operation,
    code: error?.code || 'OPENCLAW_ERROR',
    message: error instanceof Error ? error.message : 'OpenClaw operation failed',
    retryable: ['TIMEOUT', 'COMMAND_FAILED', 'CANCELLED'].includes(error?.code),
  };
}

function compactSession(session) {
  return {
    key: session.key,
    sessionId: session.sessionId,
    status: session.status || (session.abortedLastRun ? 'aborted' : 'done'),
    updatedAt: session.updatedAt ? new Date(session.updatedAt).toISOString() : undefined,
    lastInteractionAt: session.lastInteractionAt ? new Date(session.lastInteractionAt).toISOString() : undefined,
    model: session.model,
    provider: session.modelProvider,
    totalTokens: session.totalTokens,
    contextTokens: session.contextTokens,
  };
}

export class OpenClawAdapter {
  constructor(options = {}) {
    this.agentId = options.agentId || AGENT_ID;
    this.dashboardSessionKey = options.dashboardSessionKey || DASHBOARD_SESSION_KEY;
    this.command = options.command || 'openclaw';
    this.commandArgs = options.commandArgs || [];
    this.defaultTimeoutMs = options.defaultTimeoutMs || Number(process.env.OPENCLAW_COMMAND_TIMEOUT_MS || 30_000);
  }

  async executeJson(args, options = {}) {
    return runJsonProcess(this.command, [...this.commandArgs, ...args], {
      timeoutMs: options.timeoutMs || this.defaultTimeoutMs,
      signal: options.signal,
    });
  }

  async getStatus() {
    const checkedAt = new Date().toISOString();
    try {
      const raw = await this.executeJson(['status', '--json']);
      const agent = raw.agents?.agents?.find((item) => item.id === this.agentId);
      const recent = raw.sessions?.recent?.[0];
      return {
        configured: true,
        reachable: Boolean(raw.gateway?.reachable),
        state: raw.gateway?.reachable ? (raw.gateway?.error ? 'degraded' : 'online') : 'offline',
        detail: raw.gateway?.reachable ? (raw.gateway?.error ? 'Dum-E gateway is reachable with limited diagnostics' : 'Dum-E gateway is reachable') : (raw.gateway?.error || 'Dum-E gateway is unavailable'),
        warning: raw.gateway?.error || undefined,
        version: raw.runtimeVersion,
        gatewayUrl: raw.gateway?.url,
        gatewayMode: raw.gateway?.mode,
        agent: {
          id: agent?.id || this.agentId,
          name: 'Dum-E',
          workspace: agent?.workspaceDir,
          model: recent?.model || raw.sessions?.defaults?.model,
          provider: recent?.runtime,
        },
        dashboardSessionKey: this.dashboardSessionKey,
        sessionCount: raw.sessions?.count || 0,
        lastActivityAt: recent?.updatedAt ? new Date(recent.updatedAt).toISOString() : undefined,
        checkedAt,
      };
    } catch (error) {
      return {
        configured: true,
        reachable: false,
        state: 'offline',
        detail: 'Dum-E gateway could not be reached',
        agent: { id: this.agentId, name: 'Dum-E' },
        dashboardSessionKey: this.dashboardSessionKey,
        checkedAt,
        error: structuredFailure(error, 'status'),
      };
    }
  }

  async getHealth() {
    try {
      const result = await runProcess(this.command, [...this.commandArgs, 'health'], { timeoutMs: this.defaultTimeoutMs });
      return { healthy: true, checkedAt: new Date().toISOString(), summary: result.stdout.trim().split('\n').slice(0, 6) };
    } catch (error) {
      return { healthy: false, checkedAt: new Date().toISOString(), error: structuredFailure(error, 'health') };
    }
  }

  async getAgentInfo() {
    const agents = await this.executeJson(['agents', 'list', '--json']);
    const agent = agents.find((item) => item.id === this.agentId);
    if (!agent) throw Object.assign(new Error(`OpenClaw agent ${this.agentId} was not found`), { code: 'AGENT_NOT_FOUND' });
    return {
      id: agent.id,
      name: agent.identityName || 'Dum-E',
      workspace: agent.workspace,
      model: agent.model,
      isDefault: Boolean(agent.isDefault),
    };
  }

  async listSessions(limit = 20) {
    const raw = await this.executeJson(['sessions', '--agent', this.agentId, '--limit', String(limit), '--json']);
    return {
      total: raw.totalCount ?? raw.count ?? 0,
      sessions: (raw.sessions || []).map(compactSession),
      dashboardSessionKey: this.dashboardSessionKey,
    };
  }

  async getRecentActivity(limit = 10) {
    const sessions = await this.listSessions(limit);
    return sessions.sessions.map((session) => ({
      id: session.sessionId || session.key,
      type: 'agent-session',
      title: session.key === this.dashboardSessionKey ? 'Dashboard conversation' : 'Dum-E conversation',
      status: session.status,
      occurredAt: session.lastInteractionAt || session.updatedAt,
      sessionKey: session.key,
      model: session.model,
    }));
  }

  async runAgentTurn(message, options = {}) {
    const text = String(message || '').trim();
    if (!text || text.length > 12_000) throw Object.assign(new Error('Message must contain 1-12000 characters'), { code: 'INVALID_MESSAGE' });
    const timeoutSeconds = Math.max(10, Math.min(600, Math.ceil((options.timeoutMs || 180_000) / 1000)));
    const raw = await this.executeJson([
      'agent', '--agent', this.agentId,
      '--session-key', options.sessionKey || this.dashboardSessionKey,
      '--message', text,
      '--timeout', String(timeoutSeconds),
      '--json',
    ], { timeoutMs: options.processTimeoutMs || (timeoutSeconds + 10) * 1000, signal: options.signal });
    const payloads = raw.result?.payloads || [];
    return {
      runId: raw.runId,
      status: raw.status === 'ok' ? 'completed' : 'failed',
      response: payloads.map((payload) => payload.text).filter(Boolean).join('\n\n'),
      sessionKey: options.sessionKey || this.dashboardSessionKey,
      sessionId: raw.result?.meta?.agentMeta?.sessionId,
      model: raw.result?.meta?.agentMeta?.model,
      provider: raw.result?.meta?.agentMeta?.provider,
      durationMs: raw.result?.meta?.durationMs,
      usage: raw.result?.meta?.agentMeta?.usage,
      completedAt: new Date().toISOString(),
    };
  }

  async getMemoryStatus(options = {}) {
    try {
      const raw = await this.executeJson(['memory', 'status', '--agent', this.agentId, ...(options.index ? ['--index'] : []), '--json'], { timeoutMs: options.index ? 180_000 : this.defaultTimeoutMs });
      const status = Array.isArray(raw) ? raw.find((item) => item.agentId === this.agentId)?.status : raw.status;
      return {
        state: status?.dirty ? 'degraded' : 'ready',
        backend: status?.backend,
        files: status?.files || 0,
        chunks: status?.chunks || 0,
        dirty: Boolean(status?.dirty),
        provider: status?.provider,
        model: status?.model,
        vectorEnabled: Boolean(status?.vector?.enabled),
        fullTextEnabled: Boolean(status?.fts?.enabled),
        checkedAt: new Date().toISOString(),
      };
    } catch (error) {
      return { state: 'offline', files: 0, chunks: 0, dirty: true, checkedAt: new Date().toISOString(), error: structuredFailure(error, 'memory-status') };
    }
  }

  async searchMemory(query, options = {}) {
    const text = String(query || '').trim();
    if (!text || text.length > 500) throw Object.assign(new Error('Memory query must contain 1-500 characters'), { code: 'INVALID_QUERY' });
    const raw = await this.executeJson([
      'memory', 'search', '--agent', this.agentId,
      '--query', text,
      '--max-results', String(Math.max(1, Math.min(25, options.limit || 10))),
      '--json',
    ]);
    return { query: text, results: raw.results || [] };
  }

  async reindexMemory() {
    return this.getMemoryStatus({ index: true });
  }

  async getUsageSummary() {
    const sessions = await this.listSessions(100);
    return sessions.sessions.reduce((summary, session) => ({
      sessions: summary.sessions + 1,
      totalTokens: summary.totalTokens + (session.totalTokens || 0),
      contextTokens: summary.contextTokens + (session.contextTokens || 0),
      lastActivityAt: !summary.lastActivityAt || (session.updatedAt && session.updatedAt > summary.lastActivityAt) ? session.updatedAt : summary.lastActivityAt,
    }), { sessions: 0, totalTokens: 0, contextTokens: 0, lastActivityAt: undefined });
  }

  async getMcpStatus() {
    try {
      const raw = await this.executeJson(['mcp', 'list', '--json']);
      return { state: 'ready', servers: raw && typeof raw === 'object' ? raw : {} };
    } catch (error) {
      return { state: 'degraded', servers: {}, error: structuredFailure(error, 'mcp-list') };
    }
  }

  async sendApprovedMessage({ channel, target, message }) {
    const safeChannel = String(channel || '').trim();
    const safeTarget = String(target || '').trim();
    const safeMessage = String(message || '').trim();
    if (!safeChannel || !safeTarget || !safeMessage) throw Object.assign(new Error('Channel, target, and message are required'), { code: 'VALIDATION_ERROR' });
    const raw = await this.executeJson(['message', 'send', '--channel', safeChannel, '--target', safeTarget, '--message', safeMessage, '--json'], { timeoutMs: 60_000 });
    return { ok: true, channel: safeChannel, target: safeTarget, resultId: raw.id || raw.messageId };
  }
}

export const openClawAdapter = new OpenClawAdapter();
