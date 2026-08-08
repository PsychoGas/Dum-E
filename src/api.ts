import type { ApplicationItem, CaptureItem, DashboardTurn, DocumentItem, Goal, Habit, IntegrationStatus, JournalEntry, MemoryIndexStatus, MemoryProjection, MemorySearchResult, OpenClawActivity, OpenClawChannelStatus, OpenClawEvent, OpenClawReply, OpenClawStatusPayload, Person, StoreShape, SubscriptionEntry, TaskItem, WatchListItem } from './types';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || `Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export function fetchStore() {
  return requestJson<StoreShape>('/api/store');
}

export function fetchBriefing() {
  return requestJson<{ briefing: string }>('/api/briefing');
}

export function fetchIntegrations() {
  return requestJson<IntegrationStatus[]>('/api/integrations');
}

export function fetchOpenClawStatus() {
  return requestJson<OpenClawStatusPayload>('/api/openclaw/status');
}

export function fetchOpenClawChannels() {
  return requestJson<OpenClawChannelStatus[]>('/api/openclaw/channels');
}

export function fetchOpenClawEvents() {
  return requestJson<OpenClawEvent[]>('/api/openclaw/events');
}

export function postOpenClawEvent(event: Partial<OpenClawEvent> & { content: string }) {
  return requestJson<OpenClawEvent>('/api/openclaw/events', {
    method: 'POST',
    body: JSON.stringify(event),
  });
}

export function createOpenClawReply(payload: { id?: string; eventId: string; channel?: string; target?: string; originalContent?: string; draftContent?: string; note?: string }) {
  return requestJson<Record<string, unknown>>('/api/openclaw/replies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function acceptOpenClawTriage(eventId: string, target?: OpenClawEvent['suggestedKind']) {
  return requestJson<OpenClawEvent>(`/api/openclaw/events/${eventId}/accept`, {
    method: 'POST',
    body: JSON.stringify({ target }),
  });
}

export function approveOpenClawReply(replyId: string) {
  return requestJson<OpenClawReply>(`/api/openclaw/replies/${replyId}/approve`, {
    method: 'POST',
  });
}

export function updateOpenClawReply(replyId: string, payload: { draftContent?: string; note?: string; target?: string }) {
  return requestJson<OpenClawReply>(`/api/openclaw/replies/${replyId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function sendOpenClawReply(replyId: string) {
  return requestJson<OpenClawReply>(`/api/openclaw/replies/${replyId}/send`, {
    method: 'POST',
  });
}

export function createDashboardTurn(message: string, idempotencyKey: string) {
  return requestJson<DashboardTurn>('/api/openclaw/turn', {
    method: 'POST',
    body: JSON.stringify({ message, idempotencyKey, kind: 'chat' }),
  });
}

export function fetchDashboardTurns() {
  return requestJson<DashboardTurn[]>('/api/openclaw/turns');
}

export function fetchOpenClawActivity() {
  return requestJson<OpenClawActivity[]>('/api/openclaw/activity');
}

export function fetchMemoryStatus() {
  return requestJson<MemoryIndexStatus>('/api/openclaw/memory/status');
}

export function fetchMemoryProjection() {
  return requestJson<MemoryProjection>('/api/openclaw/memory/projection');
}

export function searchOpenClawMemory(query: string) {
  return requestJson<{ query: string; results: MemorySearchResult[] }>(`/api/openclaw/memory/search?q=${encodeURIComponent(query)}`);
}

export function reindexOpenClawMemory() {
  return requestJson<MemoryIndexStatus>('/api/openclaw/memory/reindex', {
    method: 'POST',
  });
}

export function requestMemoryChange(action: 'remember' | 'forget' | 'correct', content: string, confirmed = false) {
  return requestJson<DashboardTurn>('/api/openclaw/memory/request', {
    method: 'POST',
    body: JSON.stringify({ action, content, confirmed, idempotencyKey: crypto.randomUUID() }),
  });
}

export function createAppTask(task: Omit<TaskItem, 'id'>) {
  return requestJson<TaskItem>('/api/internal/mcp/tasks', { method: 'POST', body: JSON.stringify(task) });
}

export function updateAppTask(id: string, patch: Partial<TaskItem>) {
  return requestJson<TaskItem>(`/api/internal/mcp/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function deleteAppTask(id: string) {
  return requestJson<{ deleted: boolean; id: string }>(`/api/app/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function createAppCapture(capture: Pick<CaptureItem, 'content' | 'source'>) {
  return requestJson<CaptureItem>('/api/internal/mcp/captures', { method: 'POST', body: JSON.stringify(capture) });
}

export function updateAppCapture(id: string, patch: Pick<Partial<CaptureItem>, 'triage'>) {
  return requestJson<CaptureItem>(`/api/app/captures/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function createAppApplication(application: Pick<ApplicationItem, 'company' | 'role' | 'source' | 'status'> & Partial<ApplicationItem>) {
  return requestJson<ApplicationItem>('/api/internal/mcp/applications', { method: 'POST', body: JSON.stringify(application) });
}

export function updateAppApplication(id: string, patch: Partial<ApplicationItem>) {
  return requestJson<ApplicationItem>(`/api/internal/mcp/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

function createFocusedResource<T>(resource: string, input: object) {
  return requestJson<T>(`/api/app/${resource}`, { method: 'POST', body: JSON.stringify(input) });
}

export const createAppPerson = (input: Omit<Person, 'id'>) => createFocusedResource<Person>('people', input);
export const createAppDocument = (input: Omit<DocumentItem, 'id' | 'uploadedAt'>) => createFocusedResource<DocumentItem>('documents', input);
export const createAppJournalEntry = (input: Omit<JournalEntry, 'id' | 'createdAt'>) => createFocusedResource<JournalEntry>('journal', input);
export const createAppHabit = (input: Omit<Habit, 'id'>) => createFocusedResource<Habit>('habits', input);
export const createAppGoal = (input: Omit<Goal, 'id'>) => createFocusedResource<Goal>('goals', input);
export const createAppSubscription = (input: Omit<SubscriptionEntry, 'id'>) => createFocusedResource<SubscriptionEntry>('subscriptions', input);
export const createAppWatchlistItem = (input: Omit<WatchListItem, 'id'>) => createFocusedResource<WatchListItem>('watchlist', input);
