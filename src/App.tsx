import { cloneElement, isValidElement, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { acceptOpenClawTriage, approveOpenClawReply, createAppApplication, createAppCapture, createAppDocument, createAppGoal, createAppHabit, createAppJournalEntry, createAppPerson, createAppSubscription, createAppTask, createAppWatchlistItem, createDashboardTurn, createOpenClawReply, deleteAppTask, fetchBriefing, fetchDashboardTurns, fetchIntegrations, fetchMemoryProjection, fetchMemoryStatus, fetchOpenClawActivity, fetchOpenClawChannels, fetchOpenClawEvents, fetchOpenClawStatus, fetchStore, reindexOpenClawMemory, requestMemoryChange, searchOpenClawMemory, sendOpenClawReply, updateAppApplication, updateAppCapture, updateAppTask, updateOpenClawReply } from './api';
import type {
  ApplicationItem,
  ApplicationStage,
  CaptureItem,
  CaptureKind,
  DocumentItem,
  DashboardTurn,
  Goal,
  Habit,
  JournalEntry,
  MemoryNode,
  MemoryIndexStatus,
  MemoryProjection,
  MemorySearchResult,
  OpenClawActivity,
  Person,
  StoreShape,
  IntegrationStatus,
  OpenClawChannelStatus,
  OpenClawEvent,
  OpenClawReply,
  OpenClawStatusPayload,
  SubscriptionEntry,
  TaskItem,
  TaskCategory,
  TaskStatus,
  ViewKey,
  WatchListItem,
} from './types';
import { initialStore } from './seed';
import { DocumentsView, GoalsView, HabitsView, JournalView, PeopleView, SubscriptionsView, WatchlistView } from './components/SecondaryViews';

const VIEW_STORAGE_KEY = 'dume-active-view';

const viewLabels: Record<ViewKey, string> = {
  overview: 'Overview',
  capture: 'Quick Capture',
  tasks: 'Tasks',
  placements: 'Placements',
  memory: 'Memory',
  people: 'Relationships',
  documents: 'Documents',
  journal: 'Journal',
  habits: 'Habits',
  goals: 'Goals',
  subscriptions: 'Subscriptions',
  watchlist: 'Watchlist',
  bridge: 'Bridge',
  audit: 'Audit',
};

const taskCategories: TaskCategory[] = ['placements', 'gym', 'personal', 'misc'];
const captureKinds: CaptureKind[] = ['unsorted', 'task', 'placement', 'memory', 'journal', 'document'];
const applicationStages: ApplicationStage[] = [
  'Not Applied',
  'Applied',
  'OA/Test Scheduled',
  'OA Completed',
  'Interview R1',
  'Interview R2',
  'Interview R3+',
  'Offer Received',
  'Offer Accepted',
  'Offer Declined',
  'Rejected',
  'Withdrawn',
];

function uid() {
  return crypto.randomUUID();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(value?: string) {
  if (!value) return 'Unset';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function priorityLabel(priority: number) {
  if (priority >= 5) return 'P0';
  if (priority === 4) return 'P1';
  if (priority === 3) return 'P2';
  return 'P3';
}

function statusTone(status: string) {
  if (status.includes('Offer') || status === 'approved' || status === 'done') return 'good';
  if (status.includes('Rejected') || status === 'blocked') return 'bad';
  if (status.includes('Scheduled') || status === 'pending approval') return 'warn';
  return 'neutral';
}

function buildReplyDraftContent(event: OpenClawEvent) {
  const text = `${event.content} ${event.sender || ''} ${event.channel}`.toLowerCase();
  if (/(placement|interview|oa|assessment|recruiter|deadline|apply|applied|portal)/.test(text)) return 'Thanks, I saw this. I’ll review and follow up shortly.';
  if (/(todo|task|follow up|remind|remember|call|reply|send|nudge|deadline)/.test(text)) return 'Got it. I’ve noted this and will handle it.';
  if (event.content.includes('?')) return 'Thanks for the message. I’ll check and get back to you.';
  return 'Noted. Thanks for the update.';
}

function synthesizeBriefing(store: StoreShape) {
  const tasks = [...store.tasks].filter((task) => task.status !== 'done').sort((a, b) => b.priority - a.priority);
  const applications = [...store.applications].filter((app) => app.status !== 'Rejected' && app.status !== 'Withdrawn');
  const captures = store.captureItems.filter((item) => item.triage === 'unsorted').length;
  const nextTask = tasks[0];
  const nextApp = applications.find((app) => app.deadline || app.oaDate || app.interviewDate);
  return [
    nextTask ? `Top task: ${nextTask.title}.` : 'No open tasks.',
    nextApp ? `Placement focus: ${nextApp.company} is at ${nextApp.status}.` : 'No active placement updates.',
    captures ? `${captures} capture item(s) still waiting for triage.` : 'No unsorted captures.',
  ].join(' ');
}

function buildSearchIndex(store: StoreShape) {
  const rows: Array<{ kind: string; title: string; meta: string; id: string; href: ViewKey }> = [];
  store.tasks.forEach((task) => rows.push({ kind: 'Task', title: task.title, meta: `${taskCategoriesLabel(task.category)} · ${priorityLabel(task.priority)}`, id: task.id, href: 'tasks' }));
  store.applications.forEach((app) => rows.push({ kind: 'Placement', title: `${app.company} · ${app.role}`, meta: app.status, id: app.id, href: 'placements' }));
  store.people.forEach((person) => rows.push({ kind: 'Person', title: person.name, meta: person.tag, id: person.id, href: 'people' }));
  store.documents.forEach((doc) => rows.push({ kind: 'Document', title: doc.title, meta: doc.version ?? doc.type, id: doc.id, href: 'documents' }));
  store.memoryNodes.forEach((node) => rows.push({ kind: 'Memory', title: node.title, meta: node.kind, id: node.id, href: 'memory' }));
  store.journalEntries.forEach((entry) => rows.push({ kind: 'Journal', title: entry.content.slice(0, 60), meta: formatDateTime(entry.createdAt), id: entry.id, href: 'journal' }));
  store.captureItems.forEach((item) => rows.push({ kind: 'Capture', title: item.content, meta: item.triage, id: item.id, href: 'capture' }));
  return rows;
}

function taskCategoriesLabel(category: TaskCategory) {
  return category[0].toUpperCase() + category.slice(1);
}

function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const control = isValidElement<{ name?: string }>(children)
    ? cloneElement(children, { name: children.props.name || label.toLowerCase().replace(/[^a-z0-9]+/g, '-') })
    : children;
  return (
    <label className="field">
      <span>{label}</span>
      {control}
    </label>
  );
}

function Chip({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad'; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{children}</span>;
}

function App() {
  const [store, setStore] = useState<StoreShape>(initialStore);
  const [activeView, setActiveView] = useState<ViewKey>(() => (window.localStorage.getItem(VIEW_STORAGE_KEY) as ViewKey) || 'overview');
  const [query, setQuery] = useState('');
  const [catchUp, setCatchUp] = useState(synthesizeBriefing(initialStore));
  const [selectedMemory, setSelectedMemory] = useState<string>(store.memoryNodes[0]?.id ?? '');
  const [connectors, setConnectors] = useState<IntegrationStatus[]>([]);
  const [openClawChannels, setOpenClawChannels] = useState<OpenClawChannelStatus[]>([]);
  const [openClawEvents, setOpenClawEvents] = useState<OpenClawEvent[]>([]);
  const [openClawStatus, setOpenClawStatus] = useState<OpenClawStatusPayload | null>(null);
  const [dashboardTurns, setDashboardTurns] = useState<DashboardTurn[]>([]);
  const [openClawActivity, setOpenClawActivity] = useState<OpenClawActivity[]>([]);
  const [memoryStatus, setMemoryStatus] = useState<MemoryIndexStatus | null>(null);
  const [memoryProjection, setMemoryProjection] = useState<MemoryProjection | null>(null);
  const [memorySearchResults, setMemorySearchResults] = useState<MemorySearchResult[]>([]);
  const [integrationError, setIntegrationError] = useState('');
  const [loading, setLoading] = useState(true);
  const [turnSubmitting, setTurnSubmitting] = useState(false);
  const [openClawMessage, setOpenClawMessage] = useState('');
  const [memorySearchQuery, setMemorySearchQuery] = useState('');

  useEffect(() => {
    window.localStorage.setItem(VIEW_STORAGE_KEY, activeView);
  }, [activeView]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const remoteStore = await fetchStore();
        if (!active) return;
        setStore(remoteStore);
        setCatchUp(synthesizeBriefing(remoteStore));
        setLoading(false);

        const results = await Promise.allSettled([
          fetchIntegrations(), fetchBriefing(), fetchOpenClawStatus(), fetchOpenClawChannels(), fetchOpenClawEvents(),
          fetchDashboardTurns(), fetchOpenClawActivity(), fetchMemoryStatus(), fetchMemoryProjection(),
        ]);
        if (!active) return;
        if (results[0].status === 'fulfilled') setConnectors(results[0].value);
        if (results[1].status === 'fulfilled') setCatchUp(results[1].value.briefing);
        if (results[2].status === 'fulfilled') setOpenClawStatus(results[2].value);
        if (results[3].status === 'fulfilled') setOpenClawChannels(results[3].value);
        if (results[4].status === 'fulfilled') setOpenClawEvents(results[4].value);
        if (results[5].status === 'fulfilled') setDashboardTurns(results[5].value);
        if (results[6].status === 'fulfilled') setOpenClawActivity(results[6].value);
        if (results[7].status === 'fulfilled') setMemoryStatus(results[7].value);
        if (results[8].status === 'fulfilled') setMemoryProjection(results[8].value);
        const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
        setIntegrationError(failures.length ? `${failures.length} integration check(s) failed` : '');
      } catch (error) {
        if (!active) return;
        setLoading(false);
        setIntegrationError(error instanceof Error ? error.message : 'Dum-E integration is unavailable');
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const refresh = async () => {
      try {
        const [remoteStore, status, turns, activity, remoteMemoryStatus, projection] = await Promise.all([
          fetchStore(), fetchOpenClawStatus(), fetchDashboardTurns(), fetchOpenClawActivity(), fetchMemoryStatus(), fetchMemoryProjection(),
        ]);
        setStore(remoteStore);
        setOpenClawStatus(status);
        setDashboardTurns(turns);
        setOpenClawActivity(activity);
        setMemoryStatus(remoteMemoryStatus);
        setMemoryProjection(projection);
        setIntegrationError('');
      } catch (error) {
        setIntegrationError(error instanceof Error ? error.message : 'Dum-E refresh failed');
      }
    };
    const activeTurn = dashboardTurns.some((turn) => turn.state === 'queued' || turn.state === 'running');
    const timer = window.setInterval(() => { void refresh(); }, activeTurn ? 1_500 : 15_000);
    return () => window.clearInterval(timer);
  }, [dashboardTurns]);

  const searchIndex = useMemo(() => buildSearchIndex(store), [store]);
  const searchResults = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    return searchIndex.filter((row) => `${row.kind} ${row.title} ${row.meta}`.toLowerCase().includes(normalized)).slice(0, 12);
  }, [query, searchIndex]);

  const dueTasks = [...store.tasks].filter((task) => task.status !== 'done').sort((a, b) => b.priority - a.priority);
  const urgentApplications = [...store.applications].filter((app) => app.status !== 'Rejected' && app.status !== 'Withdrawn');

  const openClawConnector = connectors.find((connector) => connector.key === 'openclaw');

  async function refreshStructuredStore() {
    const remoteStore = await fetchStore();
    setStore(remoteStore);
    setCatchUp(synthesizeBriefing(remoteStore));
  }

  function createTask(title: string, category: TaskCategory, dueDate?: string) {
    if (!title.trim()) return;
    void createAppTask({ title: title.trim(), category, status: 'todo', priority: category === 'placements' ? 5 : 3, dueDate: dueDate || undefined }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function updateTask(id: string, patch: Partial<TaskItem>) {
    void updateAppTask(id, patch).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function deleteTask(id: string) {
    void deleteAppTask(id).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function capture(content: string, source: CaptureItem['source'] = 'text') {
    if (!content.trim()) return;
    void createAppCapture({ content: content.trim(), source }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function triageCapture(id: string, target: CaptureKind) {
    void updateAppCapture(id, { triage: target }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createPlacement(company: string, role: string, status: ApplicationStage, deadline?: string) {
    if (!company.trim() || !role.trim()) return;
    void createAppApplication({ company: company.trim(), role: role.trim(), source: 'manual', status, deadline }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function updateApplication(id: string, patch: Partial<ApplicationItem>) {
    void updateAppApplication(id, patch).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createMemory(title: string, content: string, kind: MemoryNode['kind'] = 'semantic') {
    if (!title.trim() || !content.trim()) return;
    void requestMemoryChange('remember', `${title.trim()}\n\n${content.trim()}\n\nRequested memory type: ${kind}`).then((turn) => setDashboardTurns((current) => [turn, ...current])).catch((error) => setIntegrationError(error.message));
  }

  function createPerson(name: string, tag: string, photo?: string) {
    if (!name.trim()) return;
    void createAppPerson({ name: name.trim(), tag: tag.trim() || 'contact', photo: photo?.trim(), lastContacted: todayIso(), notes: '', linkedCompany: '' }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createDocument(title: string, type: string, version?: string) {
    if (!title.trim()) return;
    void createAppDocument({ title: title.trim(), type: type.trim() || 'file', version: version?.trim() }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createJournal(content: string) {
    if (!content.trim()) return;
    void createAppJournalEntry({ content: content.trim() }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createHabit(name: string, cadence: string) {
    if (!name.trim()) return;
    void createAppHabit({ name: name.trim(), cadence: cadence.trim() || 'daily', streak: 0, longestStreak: 0 }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createGoal(title: string, timeframe: string, description: string) {
    if (!title.trim()) return;
    void createAppGoal({ title: title.trim(), timeframe: timeframe.trim() || 'quarter', status: 'active', description: description.trim() }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createSubscription(name: string, amount: number, cycle: SubscriptionEntry['cycle']) {
    if (!name.trim()) return;
    void createAppSubscription({ name: name.trim(), amount, cycle, renewalDate: todayIso(), category: 'general' }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  function createWatchlist(title: string, type: WatchListItem['type']) {
    if (!title.trim()) return;
    void createAppWatchlistItem({ title: title.trim(), type, status: 'to-consume', tags: [] }).then(refreshStructuredStore).catch((error) => setIntegrationError(error.message));
  }

  async function createReplyDraft(event: OpenClawEvent) {
    if (store.openClawReplies.some((reply) => reply.eventId === event.id)) return;
    const replyId = uid();
    const target = event.target || event.sender || event.channel;
    await createOpenClawReply({
      id: replyId,
      eventId: event.id,
      channel: event.channel,
      target,
      originalContent: event.content,
      draftContent: buildReplyDraftContent(event),
      note: event.suggestedReason,
    });
    await refreshOpenClawBridge();
    await refreshStructuredStore();
  }

  async function updateReplyDraft(replyId: string, draftContent: string) {
    const reply = store.openClawReplies.find((item) => item.id === replyId);
    await updateOpenClawReply(replyId, { draftContent, note: reply?.note || '', target: reply?.target });
    await refreshOpenClawBridge();
    await refreshStructuredStore();
  }

  async function updateReplyTarget(replyId: string, target: string) {
    const reply = store.openClawReplies.find((item) => item.id === replyId);
    await updateOpenClawReply(replyId, { target, draftContent: reply?.draftContent, note: reply?.note || '' });
    await refreshOpenClawBridge();
    await refreshStructuredStore();
  }

  async function approveReplyDraft(replyId: string) {
    await approveOpenClawReply(replyId).catch(() => undefined);
    await refreshOpenClawBridge();
  }

  async function sendReplyDraft(replyId: string) {
    try {
      await sendOpenClawReply(replyId);
      await refreshOpenClawBridge();
    } catch {
      // keep draft in place if OpenClaw rejects the send
    }
  }

  async function refreshBriefing() {
    try {
      const remoteBriefing = await fetchBriefing();
      setCatchUp(remoteBriefing.briefing);
    } catch {
      setCatchUp(synthesizeBriefing(store));
    }
  }

  async function refreshOpenClawBridge() {
    try {
      const [remoteStore, status, channels, events, turns, activity, remoteMemoryStatus, projection] = await Promise.all([
        fetchStore(),
        fetchOpenClawStatus(),
        fetchOpenClawChannels(),
        fetchOpenClawEvents(),
        fetchDashboardTurns(),
        fetchOpenClawActivity(),
        fetchMemoryStatus(),
        fetchMemoryProjection(),
      ]);
      setStore(remoteStore);
      setOpenClawStatus(status);
      setOpenClawChannels(channels);
      setOpenClawEvents(events);
      setDashboardTurns(turns);
      setOpenClawActivity(activity);
      setMemoryStatus(remoteMemoryStatus);
      setMemoryProjection(projection);
      setIntegrationError('');
    } catch (error) {
      setIntegrationError(error instanceof Error ? error.message : 'Dum-E diagnostics refresh failed');
    }
  }

  async function sendToOpenClaw() {
    const message = openClawMessage.trim();
    if (!message || turnSubmitting) return;
    setTurnSubmitting(true);
    setIntegrationError('');
    try {
      const turn = await createDashboardTurn(message, uid());
      setDashboardTurns((current) => [turn, ...current.filter((item) => item.id !== turn.id)]);
      setOpenClawMessage('');
    } catch (error) {
      setIntegrationError(error instanceof Error ? error.message : 'Dum-E turn failed');
    } finally {
      setTurnSubmitting(false);
    }
  }

  async function acceptBridgeEvent(eventId: string, target?: OpenClawEvent['suggestedKind']) {
    await acceptOpenClawTriage(eventId, target);
    await refreshOpenClawBridge();
  }

  async function searchCanonicalMemory() {
    if (!memorySearchQuery.trim()) return;
    try {
      const result = await searchOpenClawMemory(memorySearchQuery.trim());
      setMemorySearchResults(result.results);
      setIntegrationError('');
    } catch (error) {
      setIntegrationError(error instanceof Error ? error.message : 'Memory search failed');
    }
  }

  async function reindexMemory() {
    try {
      setMemoryStatus(await reindexOpenClawMemory());
      setMemoryProjection(await fetchMemoryProjection());
    } catch (error) {
      setIntegrationError(error instanceof Error ? error.message : 'Memory reindex failed');
    }
  }

  async function forgetCanonicalMemory(entry: MemoryProjection['entries'][number]) {
    try {
      const turn = await requestMemoryChange('forget', `Source: ${entry.sourcePath}:${entry.sourceLine}\nMemory: ${entry.content}`, true);
      setDashboardTurns((current) => [turn, ...current]);
    } catch (error) {
      setIntegrationError(error instanceof Error ? error.message : 'Forget request failed');
    }
  }

  const section = useMemo(() => {
    if (activeView === 'overview') {
      return (
        <div className="stack">
          <div className="summary-grid">
            <Panel title="Today">
              <p className="briefing">{catchUp}</p>
              <div className="inline-actions">
                <button className="button" onClick={refreshBriefing}>Catch me up</button>
                <button className="button subtle" onClick={() => setQuery('')}>Clear search</button>
              </div>
            </Panel>
            <Panel title="Connectors">
              <div className="connector-list">
                {(connectors.length ? connectors : [
                  { key: 'voice', label: 'Voice', state: 'stub', detail: 'not connected yet' },
                  { key: 'email', label: 'Email', state: 'stub', detail: 'not connected yet' },
                  { key: 'calendar', label: 'Calendar', state: 'stub', detail: 'not connected yet' },
                  { key: 'browser', label: 'Browser', state: 'stub', detail: 'not connected yet' },
                ]).map((connector) => (
                  <div key={connector.key} className="connector-row">
                    <div>
                      <span>{connector.label}</span>
                      <div className="muted">{connector.detail}</div>
                    </div>
                    <Chip tone={connector.state === 'connected' ? 'good' : connector.state === 'offline' ? 'bad' : 'neutral'}>{connector.state}</Chip>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <div className="summary-grid two">
            <Panel title="Urgent tasks">
              <ul className="list">
                {dueTasks.slice(0, 5).map((task) => (
                  <li key={task.id} className="list-row">
                    <div>
                      <strong>{task.title}</strong>
                      <div className="muted">{taskCategoriesLabel(task.category)} · due {formatDate(task.dueDate)}</div>
                    </div>
                    <Chip tone={statusTone(task.status) as 'neutral' | 'good' | 'warn' | 'bad'}>{priorityLabel(task.priority)}</Chip>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Placement window">
              <ul className="list">
                {urgentApplications.slice(0, 5).map((app) => (
                  <li key={app.id} className="list-row">
                    <div>
                      <strong>{app.company}</strong>
                      <div className="muted">{app.role} · {app.status}</div>
                    </div>
                    <Chip tone={statusTone(app.status) as 'neutral' | 'good' | 'warn' | 'bad'}>{formatDate(app.deadline || app.oaDate || app.interviewDate)}</Chip>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <div className="summary-grid two">
            <Panel title="Ask Dum-E">
              <div className="stack tight">
                <div className="connector-row">
                  <div>
                    <strong>{openClawStatus?.agent?.name ?? 'Dum-E'}</strong>
                    <div className="muted">{openClawStatus?.detail ?? openClawConnector?.detail ?? 'not checked yet'}</div>
                  </div>
                  <Chip tone={openClawStatus?.state === 'online' ? 'good' : openClawStatus?.state === 'degraded' ? 'warn' : 'bad'}>{openClawStatus?.state ?? (loading ? 'checking' : 'offline')}</Chip>
                </div>
                <div className="form-row">
                  <input className="input" name="dume-message" value={openClawMessage} onChange={(event) => setOpenClawMessage(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void sendToOpenClaw(); }} placeholder="Ask the same Dum-E you use in OpenClaw" />
                  <button className="button" onClick={() => { void sendToOpenClaw(); }} disabled={turnSubmitting || dashboardTurns.some((turn) => turn.state === 'running' || turn.state === 'queued')}>{turnSubmitting ? 'Queuing…' : 'Ask'}</button>
                </div>
                {dashboardTurns[0] ? <div className="turn-response"><div className="muted">{dashboardTurns[0].state} · {dashboardTurns[0].sessionKey}</div><p>{dashboardTurns[0].response || dashboardTurns[0].error?.message || 'Dum-E is working…'}</p></div> : null}
              </div>
            </Panel>
            <Panel title="Dum-E status">
              <div className="stack tight">
                <div className="muted">Gateway: {openClawStatus?.gatewayUrl ?? 'Unavailable'}</div>
                <div className="muted">Agent: {openClawStatus?.agent?.id ?? 'main'} · {openClawStatus?.agent?.model ?? 'unknown model'}</div>
                <div className="muted">Memory: {memoryStatus?.state ?? 'unknown'} · {memoryStatus?.files ?? 0} indexed files</div>
                <div className="muted">Session: {openClawStatus?.dashboardSessionKey ?? 'not established'}</div>
                <div className="muted">Last activity: {openClawStatus?.lastActivityAt ? formatDateTime(openClawStatus.lastActivityAt) : 'none'}</div>
                {openClawStatus?.warning ? <div className="muted">Diagnostic limitation: {openClawStatus.warning}</div> : null}
              </div>
            </Panel>
          </div>

          <div className="summary-grid three">
            <Panel title="Capture inbox">
              <p className="metric">{store.captureItems.filter((item) => item.triage === 'unsorted').length}</p>
              <p className="muted">items waiting for triage</p>
            </Panel>
            <Panel title="Canonical memory">
              <p className="metric">{memoryProjection?.entryCount ?? 0}</p>
              <p className="muted">OpenClaw memory entries from {memoryProjection?.fileCount ?? 0} allowlisted files</p>
            </Panel>
            <Panel title="Audit trail">
              <p className="metric">{store.auditLog.length}</p>
              <p className="muted">actions recorded locally</p>
            </Panel>
          </div>
        </div>
      );
    }

    if (activeView === 'capture') {
      return <CaptureView store={store} capture={capture} triageCapture={triageCapture} createTask={createTask} createPlacement={createPlacement} createMemory={createMemory} createJournal={createJournal} />;
    }

    if (activeView === 'tasks') {
      return <TasksView store={store} createTask={createTask} updateTask={updateTask} deleteTask={deleteTask} />;
    }

    if (activeView === 'placements') {
      return <PlacementsView store={store} createPlacement={createPlacement} updateApplication={updateApplication} />;
    }

    if (activeView === 'memory') {
      return <MemoryView store={store} projection={memoryProjection} memoryStatus={memoryStatus} selected={selectedMemory} setSelected={setSelectedMemory} createMemory={createMemory} forgetMemory={forgetCanonicalMemory} searchQuery={memorySearchQuery} setSearchQuery={setMemorySearchQuery} searchResults={memorySearchResults} searchMemory={searchCanonicalMemory} reindexMemory={reindexMemory} />;
    }

    if (activeView === 'people') {
      return <PeopleView store={store} createPerson={createPerson} />;
    }

    if (activeView === 'documents') {
      return <DocumentsView store={store} createDocument={createDocument} />;
    }

    if (activeView === 'journal') {
      return <JournalView store={store} createJournal={createJournal} />;
    }

    if (activeView === 'habits') {
      return <HabitsView store={store} createHabit={createHabit} />;
    }

    if (activeView === 'goals') {
      return <GoalsView store={store} createGoal={createGoal} />;
    }

    if (activeView === 'subscriptions') {
      return <SubscriptionsView store={store} createSubscription={createSubscription} />;
    }

    if (activeView === 'watchlist') {
      return <WatchlistView store={store} createWatchlist={createWatchlist} />;
    }

    if (activeView === 'bridge') {
      return <BridgeView channelStatus={openClawChannels} replyDrafts={store.openClawReplies} openClawStatus={openClawStatus} memoryStatus={memoryStatus} turns={dashboardTurns} activity={openClawActivity} updateReplyDraft={updateReplyDraft} updateReplyTarget={updateReplyTarget} approveReplyDraft={approveReplyDraft} sendReplyDraft={sendReplyDraft} refreshOpenClawBridge={refreshOpenClawBridge} />;
    }

    return <AuditView store={store} />;
  }, [activeView, approveReplyDraft, catchUp, createGoal, createHabit, createJournal, createMemory, createPerson, createPlacement, createReplyDraft, createSubscription, createTask, createWatchlist, dashboardTurns, deleteTask, loading, memoryProjection, memorySearchQuery, memorySearchResults, memoryStatus, openClawActivity, openClawChannels, openClawStatus, query, refreshBriefing, refreshOpenClawBridge, selectedMemory, sendReplyDraft, store, turnSubmitting, updateReplyDraft, updateReplyTarget]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">D</div>
          <div>
            <strong>Dum-E</strong>
            <p>OpenClaw visual body</p>
          </div>
        </div>
        <div className="assistant-presence">
          <div className="connector-row">
            <div>
              <strong>{openClawStatus?.agent?.name ?? 'Dum-E'}</strong>
              <div className="muted">{openClawStatus?.agent?.model ?? 'agent main'}</div>
            </div>
            <Chip tone={openClawStatus?.state === 'online' ? 'good' : openClawStatus?.state === 'degraded' ? 'warn' : 'bad'}>{openClawStatus?.state ?? (loading ? 'checking' : 'offline')}</Chip>
          </div>
          <div className="muted">Memory {memoryStatus?.state ?? 'unknown'} · {dashboardTurns.filter((turn) => turn.state === 'running' || turn.state === 'queued').length} active turn</div>
        </div>
        <nav className="nav">
          {(Object.keys(viewLabels) as ViewKey[]).map((view) => (
            <button key={view} className={view === activeView ? 'nav-item active' : 'nav-item'} onClick={() => setActiveView(view)}>
              <span>{viewLabels[view]}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="mini-stat">
            <span>Tasks</span>
            <strong>{store.tasks.length}</strong>
          </div>
          <div className="mini-stat">
            <span>Applications</span>
            <strong>{store.applications.length}</strong>
          </div>
        </div>
      </aside>

      <main className="content">
        <header className="topbar">
          <div>
            <h1>{viewLabels[activeView]}</h1>
            <p>{synthesizeBriefing(store)}</p>
          </div>
          <div className="topbar-actions">
            <input className="search" name="global-search" placeholder="Search everything or type catch me up" value={query} onChange={(event) => setQuery(event.target.value)} />
            <button className="button subtle" onClick={refreshBriefing}>Catch up</button>
          </div>
        </header>

        {query.trim() ? (
          <Panel title="Search results">
            <div className="results-list">
              {searchResults.length ? searchResults.map((row) => (
                <button key={`${row.kind}-${row.id}`} className="search-row" onClick={() => setActiveView(row.href)}>
                  <strong>{row.title}</strong>
                  <span>{row.kind} · {row.meta}</span>
                </button>
              )) : <p className="muted">No matches for {query}.</p>}
            </div>
          </Panel>
        ) : null}

        {integrationError ? <div className="integration-error" role="status">Dum-E integration degraded: {integrationError}</div> : null}

        {loading ? <div className="loading-state" role="status">Loading structured Dum-E state…</div> : section}
      </main>
    </div>
  );
}

function CaptureView({ store, capture, triageCapture, createTask, createPlacement, createMemory, createJournal }: { store: StoreShape; capture: (content: string, source?: CaptureItem['source']) => void; triageCapture: (id: string, target: CaptureKind) => void; createTask: (title: string, category: TaskCategory, dueDate?: string) => void; createPlacement: (company: string, role: string, status: ApplicationStage, deadline?: string) => void; createMemory: (title: string, content: string, kind?: MemoryNode['kind']) => void; createJournal: (content: string) => void; }) {
  const [text, setText] = useState('');
  return (
    <div className="stack">
      <Panel title="Capture something now">
        <div className="form-row">
          <input className="input" name="quick-capture" value={text} onChange={(event) => setText(event.target.value)} placeholder="Dump a thought, reminder, email note, or voice transcript" />
          <button className="button" onClick={() => { capture(text, 'text'); setText(''); }}>Capture</button>
        </div>
      </Panel>

      <Panel title="Unsorted queue">
        <div className="list">
          {store.captureItems.map((item) => (
            <div key={item.id} className="list-row stacked">
              <div>
                <strong>{item.content}</strong>
                <div className="muted">{item.source} · {formatDateTime(item.capturedAt)}</div>
              </div>
              <div className="inline-actions wrap">
                {captureKinds.map((kind) => <button key={kind} className="button subtle small" onClick={() => triageCapture(item.id, kind)}>{kind}</button>)}
                <button className="button subtle small" onClick={() => createTask(item.content, 'personal')}>task</button>
                <button className="button subtle small" onClick={() => createMemory('Quick capture', item.content, 'episodic')}>memory</button>
                <button className="button subtle small" onClick={() => createJournal(item.content)}>journal</button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function TasksView({ store, createTask, updateTask, deleteTask }: { store: StoreShape; createTask: (title: string, category: TaskCategory, dueDate?: string) => void; updateTask: (id: string, patch: Partial<TaskItem>) => void; deleteTask: (id: string) => void; }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('personal');
  const [dueDate, setDueDate] = useState('');

  return (
    <div className="stack">
      <Panel title="New task">
        <div className="form-grid">
          <Field label="Title"><input className="input" value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value as TaskCategory)}>{taskCategories.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          </Field>
          <Field label="Due date"><input className="input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
        </div>
        <div className="inline-actions"><button className="button" onClick={() => { createTask(title, category, dueDate || undefined); setTitle(''); setDueDate(''); }}>Add task</button></div>
      </Panel>

      <Panel title="Task list">
        <div className="table">
          {store.tasks.map((task) => (
            <div key={task.id} className="table-row">
              <div>
                <strong>{task.title}</strong>
                <div className="muted">{taskCategoriesLabel(task.category)} · due {formatDate(task.dueDate)}</div>
              </div>
              <select className="input compact" value={task.status} onChange={(event) => updateTask(task.id, { status: event.target.value as TaskStatus })}>
                <option value="todo">todo</option>
                <option value="doing">doing</option>
                <option value="done">done</option>
              </select>
              <select className="input compact" value={task.priority} onChange={(event) => updateTask(task.id, { priority: clampNumber(Number(event.target.value), 1, 5) })}>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{priorityLabel(value)}</option>)}</select>
              <button className="button subtle" onClick={() => deleteTask(task.id)}>Delete</button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function PlacementsView({ store, createPlacement, updateApplication }: { store: StoreShape; createPlacement: (company: string, role: string, status: ApplicationStage, deadline?: string) => void; updateApplication: (id: string, patch: Partial<ApplicationItem>) => void; }) {
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState<ApplicationStage>('Applied');
  const [deadline, setDeadline] = useState('');

  return (
    <div className="stack">
      <Panel title="New application">
        <div className="form-grid">
          <Field label="Company"><input className="input" value={company} onChange={(event) => setCompany(event.target.value)} /></Field>
          <Field label="Role"><input className="input" value={role} onChange={(event) => setRole(event.target.value)} /></Field>
          <Field label="Status"><select className="input" value={status} onChange={(event) => setStatus(event.target.value as ApplicationStage)}>{applicationStages.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
          <Field label="Deadline"><input className="input" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} /></Field>
        </div>
        <div className="inline-actions"><button className="button" onClick={() => { createPlacement(company, role, status, deadline || undefined); setCompany(''); setRole(''); setDeadline(''); }}>Add application</button></div>
      </Panel>

      <Panel title="Tracker">
        <div className="table">
          {store.applications.map((app) => (
            <div key={app.id} className="table-row stacked">
              <div>
                <strong>{app.company}</strong>
                <div className="muted">{app.role} · source {app.source} · updated {formatDateTime(app.updatedAt)}</div>
              </div>
              <div className="inline-actions wrap">
                <select className="input compact" value={app.status} onChange={(event) => updateApplication(app.id, { status: event.target.value as ApplicationStage })}>{applicationStages.map((item) => <option key={item} value={item}>{item}</option>)}</select>
                <input className="input compact" type="date" value={app.deadline ?? ''} onChange={(event) => updateApplication(app.id, { deadline: event.target.value || undefined })} />
                <input className="input compact" type="text" placeholder="portal link" value={app.portalUrl ?? ''} onChange={(event) => updateApplication(app.id, { portalUrl: event.target.value })} />
              </div>
              <div className="muted">{app.notes || 'No notes yet.'}</div>
              <div className="muted">Rounds: {app.rounds?.length ? app.rounds.map((round) => `${round.type}${round.roundNumber ? ` #${round.roundNumber}` : ''}${round.scheduledAt ? ` · ${round.scheduledAt}` : ''}`).join(' | ') : 'None yet'}</div>
              <div className="muted">History: {app.statusHistory?.length ? app.statusHistory.slice(-3).map((entry) => `${entry.status} (${entry.source})`).join(' | ') : 'No history yet'}</div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Recent placement signals">
        <div className="stack tight">
          {store.openClawEvents.filter((event) => event.suggestedKind === 'placement' || event.channel === 'email').slice(0, 5).map((event) => (
            <div key={event.id} className="table-row stacked">
              <div>
                <strong>{event.channel}</strong>
                <div className="muted">{event.sender || event.from || 'unknown'} · {formatDateTime(event.receivedAt)}</div>
              </div>
              <div>{event.content}</div>
              <div className="inline-actions wrap">
                <Chip tone={event.triageStatus === 'accepted' ? 'good' : 'neutral'}>{event.suggestedKind || 'placement'}</Chip>
                <span className="muted">{event.suggestedReason || 'placement update'}</span>
              </div>
            </div>
          ))}
          {!store.openClawEvents.filter((event) => event.suggestedKind === 'placement' || event.channel === 'email').length ? <p className="muted">No placement signals yet.</p> : null}
        </div>
      </Panel>
    </div>
  );
}

function MemoryView({ store, projection, memoryStatus, selected, setSelected, createMemory, forgetMemory, searchQuery, setSearchQuery, searchResults, searchMemory, reindexMemory }: { store: StoreShape; projection: MemoryProjection | null; memoryStatus: MemoryIndexStatus | null; selected: string; setSelected: (id: string) => void; createMemory: (title: string, content: string, kind?: MemoryNode['kind']) => void; forgetMemory: (entry: MemoryProjection['entries'][number]) => Promise<void>; searchQuery: string; setSearchQuery: (value: string) => void; searchResults: MemorySearchResult[]; searchMemory: () => Promise<void>; reindexMemory: () => Promise<void>; }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [forgetConfirmed, setForgetConfirmed] = useState(false);
  const entries = projection?.entries ?? [];
  const selectedEntry = entries.find((entry) => entry.id === selected) ?? entries[0];
  const longTerm = entries.filter((entry) => entry.sourceType === 'long-term');
  const daily = entries.filter((entry) => entry.sourceType === 'daily');

  return (
    <div className="stack">
      <Panel title="Ask Dum-E to remember">
        <div className="form-grid">
          <Field label="Title"><input className="input" value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
          <Field label="Content"><input className="input" value={content} onChange={(event) => setContent(event.target.value)} /></Field>
        </div>
        <div className="inline-actions"><button className="button" onClick={() => { createMemory(title, content, 'semantic'); setTitle(''); setContent(''); }}>Ask Dum-E to remember</button></div>
        <p className="muted">Dum-E decides whether this belongs in daily or curated long-term memory. The browser never edits memory files directly.</p>
      </Panel>

      <div className="summary-grid two">
        <Panel title="Memory index" action={<button className="button subtle small" onClick={() => { void reindexMemory(); }}>Reindex</button>}>
          <div className="stack tight">
            <div className="connector-row"><span>Index state</span><Chip tone={memoryStatus?.state === 'ready' ? 'good' : memoryStatus?.state === 'degraded' ? 'warn' : 'bad'}>{memoryStatus?.state ?? 'unknown'}</Chip></div>
            <div className="muted">{memoryStatus?.files ?? 0} files · {memoryStatus?.chunks ?? 0} chunks</div>
            <div className="muted">{memoryStatus?.provider ?? 'unknown provider'} · {memoryStatus?.model ?? 'unknown model'}</div>
            <div className="muted">Projection: {projection?.entryCount ?? 0} entries from {projection?.fileCount ?? 0} allowlisted files</div>
          </div>
        </Panel>
        <Panel title="Selected canonical memory">
          {selectedEntry ? (
            <div className="stack tight">
              <Chip tone={selectedEntry.sourceType === 'long-term' ? 'good' : 'neutral'}>{selectedEntry.sourceType}</Chip>
              <strong>{selectedEntry.section}</strong>
              <p>{selectedEntry.content}</p>
              <div className="memory-citation">{selectedEntry.sourcePath}:{selectedEntry.sourceLine}</div>
              <label className="confirm-row"><input type="checkbox" checked={forgetConfirmed} onChange={(event) => setForgetConfirmed(event.target.checked)} /> I confirm this memory should be reviewed for removal</label>
              <button className="button subtle small" disabled={!forgetConfirmed} onClick={() => { void forgetMemory(selectedEntry); setForgetConfirmed(false); }}>Ask Dum-E to forget</button>
            </div>
          ) : <p className="muted">No canonical memory entries are available.</p>}
        </Panel>
      </div>

      <Panel title="Search Dum-E memory">
        <div className="form-row">
          <input className="input" name="memory-search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void searchMemory(); }} placeholder="Semantic search through OpenClaw memory" />
          <button className="button" onClick={() => { void searchMemory(); }}>Search</button>
        </div>
        <div className="stack tight memory-results">
          {searchResults.map((result) => <button key={result.id} className="search-row" onClick={() => { const match = entries.find((entry) => entry.sourcePath === result.sourcePath && (!result.sourceLine || entry.sourceLine === result.sourceLine)); if (match) setSelected(match.id); }}><strong>{result.snippet || 'Memory result'}</strong><span>{result.sourcePath}:{result.sourceLine ?? '?'} {result.score !== undefined ? `· score ${result.score.toFixed(3)}` : ''}</span></button>)}
        </div>
      </Panel>

      <div className="summary-grid two">
        <Panel title="Long-term memory">
          <div className="memory-list">{longTerm.map((entry) => <button key={entry.id} className={entry.id === selectedEntry?.id ? 'memory-entry active' : 'memory-entry'} onClick={() => setSelected(entry.id)}><strong>{entry.section}</strong><span>{entry.content}</span><small>{entry.sourcePath}:{entry.sourceLine}</small></button>)}</div>
        </Panel>
        <Panel title="Daily memory timeline">
          <div className="memory-list">{daily.map((entry) => <button key={entry.id} className={entry.id === selectedEntry?.id ? 'memory-entry active' : 'memory-entry'} onClick={() => setSelected(entry.id)}><strong>{entry.date} · {entry.section}</strong><span>{entry.content}</span><small>{entry.sourcePath}:{entry.sourceLine}</small></button>)}</div>
        </Panel>
      </div>

      <Panel title="Legacy app memory">
        <p className="muted">These prototype nodes are preserved for reconciliation, but they are not canonical Dum-E memory.</p>
        <div className="cards compact-grid">{store.memoryNodes.map((node) => <div key={node.id} className="card"><Chip>{node.kind}</Chip><strong>{node.title}</strong><p className="muted">{node.content}</p></div>)}</div>
      </Panel>
    </div>
  );
}

function BridgeView({
  channelStatus,
  replyDrafts,
  openClawStatus,
  memoryStatus,
  turns,
  activity,
  updateReplyDraft,
  updateReplyTarget,
  approveReplyDraft,
  sendReplyDraft,
  refreshOpenClawBridge,
}: {
  channelStatus: OpenClawChannelStatus[];
  replyDrafts: OpenClawReply[];
  openClawStatus: OpenClawStatusPayload | null;
  memoryStatus: MemoryIndexStatus | null;
  turns: DashboardTurn[];
  activity: OpenClawActivity[];
  updateReplyDraft: (replyId: string, draftContent: string) => Promise<void>;
  updateReplyTarget: (replyId: string, target: string) => Promise<void>;
  approveReplyDraft: (replyId: string) => Promise<void>;
  sendReplyDraft: (replyId: string) => Promise<void>;
  refreshOpenClawBridge: () => Promise<void>;
}) {
  return (
    <div className="stack">
      <div className="summary-grid two">
        <Panel title="Bridge status">
          <div className="stack tight">
            <div className="muted">{openClawStatus?.detail ?? 'Waiting for OpenClaw status'}</div>
            <div className="muted">Gateway: {openClawStatus?.gatewayUrl ?? 'unavailable'} · {openClawStatus?.state ?? 'offline'}</div>
            <div className="muted">Agent: {openClawStatus?.agent?.name ?? 'Dum-E'} ({openClawStatus?.agent?.id ?? 'main'})</div>
            <div className="muted">Model: {openClawStatus?.agent?.model ?? 'unknown'}</div>
            <div className="muted">Dashboard session: {openClawStatus?.dashboardSessionKey ?? 'unavailable'}</div>
            <div className="inline-actions">
              <button className="button subtle" onClick={() => { void refreshOpenClawBridge(); }}>Refresh bridge</button>
            </div>
          </div>
        </Panel>
        <Panel title="Channel presence">
          <div className="stack tight">
            {channelStatus.map((channel) => (
              <div key={channel.key} className="connector-row">
                <div>
                  <strong>{channel.label}</strong>
                  <div className="muted">{channel.detail}</div>
                </div>
                <Chip tone={channel.state === 'connected' ? 'good' : 'neutral'}>{channel.state}</Chip>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="summary-grid three">
        <Panel title="Memory index">
          <p className="metric small">{memoryStatus?.state ?? 'unknown'}</p>
          <p className="muted">{memoryStatus?.files ?? 0} files · {memoryStatus?.chunks ?? 0} chunks</p>
        </Panel>
        <Panel title="Dashboard turns">
          <p className="metric small">{turns.length}</p>
          <p className="muted">{turns.filter((turn) => turn.state === 'running' || turn.state === 'queued').length} currently active</p>
        </Panel>
        <Panel title="Last error">
          <p className="muted">{turns.find((turn) => turn.state === 'failed')?.error?.message || openClawStatus?.error?.message || 'No recent integration error'}</p>
        </Panel>
      </div>

      <Panel title="Recent dashboard turns">
        <div className="stack tight">
          {turns.length ? turns.slice(0, 10).map((turn) => <div key={turn.id} className="table-row stacked"><div className="inline-actions wrap"><Chip tone={turn.state === 'completed' ? 'good' : turn.state === 'failed' ? 'bad' : 'warn'}>{turn.state}</Chip><span className="muted">{turn.sessionKey}</span></div><strong>{turn.message}</strong><p>{turn.response || turn.error?.message || 'Dum-E is working…'}</p><div className="muted">{formatDateTime(turn.createdAt)} {turn.model ? `· ${turn.model}` : ''}</div></div>) : <p className="muted">No dashboard turns in this server process yet.</p>}
        </div>
      </Panel>

      <Panel title="Reply queue">
        <div className="stack tight">
          {replyDrafts.length ? replyDrafts.map((reply) => (
            <div key={reply.id} className="table-row stacked">
              <div className="inline-actions wrap">
                <Chip tone={reply.status === 'sent' ? 'good' : reply.status === 'approved' ? 'warn' : 'neutral'}>{reply.status}</Chip>
                <span className="muted">{reply.channel} · {reply.originalContent.slice(0, 60)}</span>
              </div>
              <div className="form-grid">
                <Field label="Target"><input className="input" value={reply.target} onChange={(event) => { void updateReplyTarget(reply.id, event.target.value); }} placeholder="chat id or handle" /></Field>
              </div>
              <textarea className="textarea" name={`reply-${reply.id}`} rows={3} value={reply.draftContent} onChange={(event) => updateReplyDraft(reply.id, event.target.value)} />
              <div className="inline-actions wrap">
                <button className="button subtle small" onClick={() => { approveReplyDraft(reply.id); }}>Approve</button>
                <button className="button small" onClick={() => { void sendReplyDraft(reply.id); }} disabled={reply.status !== 'approved'}>Send</button>
              </div>
              <div className="muted">{reply.note || 'Draft a response, approve it, then send through OpenClaw.'}</div>
            </div>
          )) : <p className="muted">No reply drafts yet.</p>}
        </div>
      </Panel>

      <Panel title="Recent agent activity">
        <div className="stack tight">
          {activity.length ? activity.map((event) => (
            <div key={event.id} className="table-row stacked">
              <div>
                <strong>{event.title}</strong>
                <div className="muted">{event.type} · {event.status} · {event.model || 'model unavailable'}</div>
              </div>
              <div className="muted">{event.sessionKey}</div>
              <div className="muted">{event.occurredAt ? formatDateTime(event.occurredAt) : 'Time unavailable'}</div>
            </div>
          )) : <p className="muted">No recent Dum-E activity available.</p>}
        </div>
      </Panel>
    </div>
  );
}

function AuditView({ store }: { store: StoreShape }) {
  return (
    <Panel title="Audit trail">
      <div className="stack tight">
        {store.auditLog.map((entry) => (
          <div key={entry.id} className="table-row stacked">
            <div>
              <strong>{entry.action}</strong>
              <div className="muted">{formatDateTime(entry.timestamp)} · tier {entry.tier}</div>
            </div>
            <Chip tone={statusTone(entry.status) as 'neutral' | 'good' | 'warn' | 'bad'}>{entry.status}</Chip>
            <div className="muted">{entry.reason}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export default App;
