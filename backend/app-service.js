import { randomUUID } from 'node:crypto';

const taskCategories = new Set(['placements', 'gym', 'personal', 'misc']);
const taskStatuses = new Set(['todo', 'doing', 'done']);
const applicationStatuses = new Set([
  'Not Applied', 'Applied', 'OA/Test Scheduled', 'OA Completed', 'Interview R1', 'Interview R2', 'Interview R3+',
  'Offer Received', 'Offer Accepted', 'Offer Declined', 'Rejected', 'Withdrawn',
]);

function text(value, field, max = 500) {
  const normalized = String(value || '').trim();
  if (!normalized || normalized.length > max) throw Object.assign(new Error(`${field} must contain 1-${max} characters`), { code: 'VALIDATION_ERROR' });
  return normalized;
}

function optionalText(value, field, max = 2_000) {
  if (value === undefined || value === null || value === '') return undefined;
  return text(value, field, max);
}

function enumValue(value, allowed, field) {
  if (!allowed.has(value)) throw Object.assign(new Error(`${field} is invalid`), { code: 'VALIDATION_ERROR' });
  return value;
}

function audit(action, reason, tier = 1) {
  return {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    action,
    tier,
    status: 'logged',
    reason,
  };
}

function paginate(items, limit = 20, offset = 0) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const page = items.slice(safeOffset, safeOffset + safeLimit);
  return {
    total: items.length,
    count: page.length,
    offset: safeOffset,
    items: page,
    hasMore: safeOffset + page.length < items.length,
    nextOffset: safeOffset + page.length < items.length ? safeOffset + page.length : undefined,
  };
}

export function createAppService({ readStore, updateStore }) {
  function createCollectionItem(collection, item, action, reason, tier = 0) {
    return updateStore((store) => ({
      store: {
        ...store,
        [collection]: [item, ...store[collection]],
        auditLog: [audit(action, reason, tier), ...store.auditLog].slice(0, 100),
      },
      result: item,
    }));
  }

  return {
    async getOverview() {
      const store = await readStore();
      return {
        counts: {
          tasks: store.tasks.length,
          openTasks: store.tasks.filter((item) => item.status !== 'done').length,
          applications: store.applications.length,
          goals: store.goals.length,
          habits: store.habits.length,
          unresolvedCaptures: store.captureItems.filter((item) => item.triage === 'unsorted').length,
          pendingApprovals: store.auditLog.filter((item) => item.status === 'pending approval').length,
        },
        priorityTasks: [...store.tasks].filter((item) => item.status !== 'done').sort((a, b) => b.priority - a.priority).slice(0, 5),
        activeApplications: store.applications.filter((item) => !['Rejected', 'Withdrawn', 'Offer Declined'].includes(item.status)).slice(0, 10),
        recentActivity: store.auditLog.slice(0, 10),
      };
    },

    async search(query, limit = 20) {
      const q = text(query, 'query', 300).toLowerCase();
      const store = await readStore();
      const rows = [];
      const add = (entityType, id, title, snippet, view, updatedAt) => {
        if (`${title} ${snippet}`.toLowerCase().includes(q)) rows.push({ entityType, id, title, snippet, view, updatedAt });
      };
      store.tasks.forEach((item) => add('task', item.id, item.title, `${item.category} ${item.status} ${item.notes || ''}`, 'tasks', item.dueDate));
      store.applications.forEach((item) => add('application', item.id, `${item.company} · ${item.role}`, `${item.status} ${item.notes || ''}`, 'placements', item.updatedAt));
      store.captureItems.forEach((item) => add('capture', item.id, item.content.slice(0, 80), `${item.source} ${item.triage}`, 'capture', item.capturedAt));
      store.memoryNodes.forEach((item) => add('legacy-memory', item.id, item.title, item.content, 'memory', item.ingestedAt));
      store.people.forEach((item) => add('person', item.id, item.name, `${item.tag} ${item.notes || ''}`, 'people', item.lastContacted));
      store.documents.forEach((item) => add('document', item.id, item.title, `${item.type} ${item.extractedText || ''}`, 'documents', item.uploadedAt));
      store.journalEntries.forEach((item) => add('journal', item.id, item.content.slice(0, 80), item.content, 'journal', item.createdAt));
      store.habits.forEach((item) => add('habit', item.id, item.name, item.cadence, 'habits'));
      store.goals.forEach((item) => add('goal', item.id, item.title, `${item.status} ${item.description}`, 'goals'));
      store.subscriptions.forEach((item) => add('subscription', item.id, item.name, `${item.category} ${item.cycle}`, 'subscriptions', item.renewalDate));
      store.watchlist.forEach((item) => add('watchlist', item.id, item.title, `${item.type} ${item.status} ${item.tags.join(' ')}`, 'watchlist'));
      return rows.slice(0, Math.max(1, Math.min(100, Number(limit) || 20)));
    },

    async listTasks(options = {}) {
      const store = await readStore();
      let items = [...store.tasks];
      if (options.status) items = items.filter((item) => item.status === options.status);
      if (options.category) items = items.filter((item) => item.category === options.category);
      return paginate(items, options.limit, options.offset);
    },

    async createTask(input, initiator = 'dume-mcp') {
      const task = {
        id: input.id || randomUUID(),
        title: text(input.title, 'title', 300),
        category: enumValue(input.category || 'personal', taskCategories, 'category'),
        status: enumValue(input.status || 'todo', taskStatuses, 'status'),
        priority: Math.max(1, Math.min(5, Number(input.priority) || 3)),
        dueDate: optionalText(input.dueDate, 'dueDate', 50),
        notes: optionalText(input.notes, 'notes', 2_000),
        linkedGoalId: optionalText(input.linkedGoalId, 'linkedGoalId', 100),
      };
      return updateStore((store) => {
        if (store.tasks.some((item) => item.id === task.id)) return { store, result: store.tasks.find((item) => item.id === task.id) };
        return {
          store: { ...store, tasks: [task, ...store.tasks], auditLog: [audit('Created task', `${initiator}: ${task.title}`), ...store.auditLog].slice(0, 100) },
          result: task,
        };
      });
    },

    async updateTask(id, patch, initiator = 'dume-mcp') {
      return updateStore((store) => {
        const existing = store.tasks.find((item) => item.id === id);
        if (!existing) throw Object.assign(new Error('Task not found'), { code: 'NOT_FOUND' });
        const next = {
          ...existing,
          ...(patch.title !== undefined ? { title: text(patch.title, 'title', 300) } : {}),
          ...(patch.category !== undefined ? { category: enumValue(patch.category, taskCategories, 'category') } : {}),
          ...(patch.status !== undefined ? { status: enumValue(patch.status, taskStatuses, 'status') } : {}),
          ...(patch.priority !== undefined ? { priority: Math.max(1, Math.min(5, Number(patch.priority))) } : {}),
          ...(patch.dueDate !== undefined ? { dueDate: optionalText(patch.dueDate, 'dueDate', 50) } : {}),
          ...(patch.notes !== undefined ? { notes: optionalText(patch.notes, 'notes', 2_000) } : {}),
        };
        return {
          store: { ...store, tasks: store.tasks.map((item) => item.id === id ? next : item), auditLog: [audit('Updated task', `${initiator}: ${id}`), ...store.auditLog].slice(0, 100) },
          result: next,
        };
      });
    },

    async deleteTask(id, initiator = 'dashboard') {
      return updateStore((store) => {
        const existing = store.tasks.find((item) => item.id === id);
        if (!existing) throw Object.assign(new Error('Task not found'), { code: 'NOT_FOUND' });
        return {
          store: { ...store, tasks: store.tasks.filter((item) => item.id !== id), auditLog: [audit('Deleted task', `${initiator}: ${id}`), ...store.auditLog].slice(0, 100) },
          result: { deleted: true, id },
        };
      });
    },

    async listApplications(options = {}) {
      const store = await readStore();
      let items = [...store.applications];
      if (options.status) items = items.filter((item) => item.status === options.status);
      if (options.company) items = items.filter((item) => item.company.toLowerCase().includes(String(options.company).toLowerCase()));
      return paginate(items, options.limit, options.offset);
    },

    async getApplication(id) {
      const store = await readStore();
      const application = store.applications.find((item) => item.id === id);
      if (!application) throw Object.assign(new Error('Application not found'), { code: 'NOT_FOUND' });
      return application;
    },

    async createApplication(input, initiator = 'dume-mcp') {
      const now = new Date().toISOString();
      const status = enumValue(input.status || 'Applied', applicationStatuses, 'status');
      const application = {
        id: input.id || randomUUID(),
        company: text(input.company, 'company', 200),
        role: text(input.role, 'role', 200),
        source: ['email-detected', 'manual', 'referral'].includes(input.source) ? input.source : 'manual',
        status,
        deadline: optionalText(input.deadline, 'deadline', 50),
        dateApplied: optionalText(input.dateApplied, 'dateApplied', 50),
        portalUrl: optionalText(input.portalUrl, 'portalUrl', 2_000),
        notes: optionalText(input.notes, 'notes', 5_000),
        updatedAt: now,
        rounds: [],
        statusHistory: [{ status, timestamp: now, source: 'manual', note: `${initiator} created application` }],
      };
      return updateStore((store) => {
        if (store.applications.some((item) => item.id === application.id)) return { store, result: store.applications.find((item) => item.id === application.id) };
        return {
          store: { ...store, applications: [application, ...store.applications], auditLog: [audit('Created application', `${initiator}: ${application.company} · ${application.role}`), ...store.auditLog].slice(0, 100) },
          result: application,
        };
      });
    },

    async updateApplication(id, patch, initiator = 'dume-mcp') {
      return updateStore((store) => {
        const existing = store.applications.find((item) => item.id === id);
        if (!existing) throw Object.assign(new Error('Application not found'), { code: 'NOT_FOUND' });
        const now = new Date().toISOString();
        const nextStatus = patch.status === undefined ? existing.status : enumValue(patch.status, applicationStatuses, 'status');
        const statusChanged = nextStatus !== existing.status;
        const next = {
          ...existing,
          ...(patch.company !== undefined ? { company: text(patch.company, 'company', 200) } : {}),
          ...(patch.role !== undefined ? { role: text(patch.role, 'role', 200) } : {}),
          ...(patch.deadline !== undefined ? { deadline: optionalText(patch.deadline, 'deadline', 50) } : {}),
          ...(patch.portalUrl !== undefined ? { portalUrl: optionalText(patch.portalUrl, 'portalUrl', 2_000) } : {}),
          ...(patch.notes !== undefined ? { notes: optionalText(patch.notes, 'notes', 5_000) } : {}),
          status: nextStatus,
          updatedAt: now,
          statusHistory: statusChanged ? [...(existing.statusHistory || []), { status: nextStatus, timestamp: now, source: 'manual', note: `${initiator} updated status` }] : (existing.statusHistory || []),
        };
        return {
          store: { ...store, applications: store.applications.map((item) => item.id === id ? next : item), auditLog: [audit('Updated application', `${initiator}: ${existing.company} · ${existing.role}`), ...store.auditLog].slice(0, 100) },
          result: next,
        };
      });
    },

    async listGoals(options = {}) {
      const store = await readStore();
      return paginate(store.goals, options.limit, options.offset);
    },

    async createPerson(input, initiator = 'dashboard') {
      const person = {
        id: input.id || randomUUID(),
        name: text(input.name, 'name', 300),
        tag: optionalText(input.tag, 'tag', 100) || 'contact',
        photo: optionalText(input.photo, 'photo', 2_000),
        lastContacted: optionalText(input.lastContacted, 'lastContacted', 50),
        notes: optionalText(input.notes, 'notes', 5_000),
        linkedCompany: optionalText(input.linkedCompany, 'linkedCompany', 300),
      };
      return createCollectionItem('people', person, 'Added contact', `${initiator}: ${person.name}`, 1);
    },

    async createDocument(input, initiator = 'dashboard') {
      const document = {
        id: input.id || randomUUID(),
        title: text(input.title, 'title', 500),
        type: optionalText(input.type, 'type', 100) || 'file',
        version: optionalText(input.version, 'version', 100),
        relatedApplicationId: optionalText(input.relatedApplicationId, 'relatedApplicationId', 100),
        uploadedAt: input.uploadedAt || new Date().toISOString(),
        extractedText: optionalText(input.extractedText, 'extractedText', 50_000),
      };
      return createCollectionItem('documents', document, 'Added document', `${initiator}: ${document.title}`, 1);
    },

    async createJournalEntry(input, initiator = 'dashboard') {
      const entry = { id: input.id || randomUUID(), content: text(input.content, 'content', 50_000), createdAt: input.createdAt || new Date().toISOString() };
      return createCollectionItem('journalEntries', entry, 'Added journal entry', `${initiator}: reflection capture`);
    },

    async createHabit(input, initiator = 'dashboard') {
      const habit = {
        id: input.id || randomUUID(),
        name: text(input.name, 'name', 300),
        cadence: optionalText(input.cadence, 'cadence', 100) || 'daily',
        streak: Math.max(0, Number(input.streak) || 0),
        longestStreak: Math.max(0, Number(input.longestStreak) || 0),
      };
      return createCollectionItem('habits', habit, 'Created habit', `${initiator}: ${habit.name}`);
    },

    async createGoal(input, initiator = 'dashboard') {
      const allowedStatuses = new Set(['active', 'paused', 'completed', 'abandoned']);
      const goal = {
        id: input.id || randomUUID(),
        title: text(input.title, 'title', 500),
        timeframe: optionalText(input.timeframe, 'timeframe', 100) || 'quarter',
        status: enumValue(input.status || 'active', allowedStatuses, 'status'),
        description: optionalText(input.description, 'description', 10_000) || '',
      };
      return createCollectionItem('goals', goal, 'Created goal', `${initiator}: ${goal.title}`);
    },

    async createSubscription(input, initiator = 'dashboard') {
      const amount = Number(input.amount);
      if (!Number.isFinite(amount) || amount < 0) throw Object.assign(new Error('amount must be a non-negative number'), { code: 'VALIDATION_ERROR' });
      const subscription = {
        id: input.id || randomUUID(),
        name: text(input.name, 'name', 300),
        amount,
        cycle: enumValue(input.cycle || 'monthly', new Set(['monthly', 'annual']), 'cycle'),
        renewalDate: optionalText(input.renewalDate, 'renewalDate', 50) || new Date().toISOString().slice(0, 10),
        category: optionalText(input.category, 'category', 100) || 'general',
      };
      return createCollectionItem('subscriptions', subscription, 'Tracked subscription', `${initiator}: ${subscription.name}`);
    },

    async createWatchlistItem(input, initiator = 'dashboard') {
      const item = {
        id: input.id || randomUUID(),
        title: text(input.title, 'title', 500),
        type: enumValue(input.type || 'article', new Set(['article', 'video', 'book', 'paper']), 'type'),
        status: enumValue(input.status || 'to-consume', new Set(['to-consume', 'in-progress', 'done']), 'status'),
        link: optionalText(input.link, 'link', 2_000),
        tags: Array.isArray(input.tags) ? input.tags.map((tag) => text(tag, 'tag', 100)).slice(0, 50) : [],
      };
      return createCollectionItem('watchlist', item, 'Added watchlist item', `${initiator}: ${item.title}`);
    },

    async createCapture(input, initiator = 'dume-mcp') {
      const capture = {
        id: input.id || randomUUID(),
        content: text(input.content, 'content', 10_000),
        capturedAt: new Date().toISOString(),
        source: ['voice', 'text', 'email'].includes(input.source) ? input.source : 'text',
        triage: 'unsorted',
      };
      return updateStore((store) => {
        if (store.captureItems.some((item) => item.id === capture.id)) return { store, result: store.captureItems.find((item) => item.id === capture.id) };
        return {
          store: { ...store, captureItems: [capture, ...store.captureItems], auditLog: [audit('Created capture', `${initiator}: captured structured input`), ...store.auditLog].slice(0, 100) },
          result: capture,
        };
      });
    },

    async listUnresolvedCaptures(options = {}) {
      const store = await readStore();
      return paginate(store.captureItems.filter((item) => item.triage === 'unsorted'), options.limit, options.offset);
    },

    async updateCapture(id, patch, initiator = 'dashboard') {
      const allowedTriage = new Set(['unsorted', 'task', 'placement', 'memory', 'journal', 'document']);
      return updateStore((store) => {
        const existing = store.captureItems.find((item) => item.id === id);
        if (!existing) throw Object.assign(new Error('Capture not found'), { code: 'NOT_FOUND' });
        const next = { ...existing, ...(patch.triage !== undefined ? { triage: enumValue(patch.triage, allowedTriage, 'triage') } : {}) };
        return {
          store: { ...store, captureItems: store.captureItems.map((item) => item.id === id ? next : item), auditLog: [audit('Updated capture', `${initiator}: ${id}`), ...store.auditLog].slice(0, 100) },
          result: next,
        };
      });
    },

    async removeSyntheticCapture(id) {
      return updateStore((store) => {
        const existing = store.captureItems.find((item) => item.id === id);
        if (!existing) throw Object.assign(new Error('Capture not found'), { code: 'NOT_FOUND' });
        if (!existing.content.startsWith('[synthetic integration test]')) throw Object.assign(new Error('Only synthetic integration fixtures can be removed here'), { code: 'VALIDATION_ERROR' });
        return {
          store: { ...store, captureItems: store.captureItems.filter((item) => item.id !== id), auditLog: [audit('Removed synthetic integration fixture', 'Safe cleanup after MCP verification', 0), ...store.auditLog].slice(0, 100) },
          result: { removed: true, id },
        };
      });
    },

    async getPendingApprovals(options = {}) {
      const store = await readStore();
      return paginate(store.auditLog.filter((item) => item.status === 'pending approval'), options.limit, options.offset);
    },

    async recordActivity(input, initiator = 'dume-mcp') {
      const entry = audit(text(input.action, 'action', 300), `${initiator}: ${text(input.reason, 'reason', 2_000)}`, 0);
      return updateStore((store) => ({
        store: { ...store, auditLog: [entry, ...store.auditLog].slice(0, 100) },
        result: entry,
      }));
    },
  };
}
