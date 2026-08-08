import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const STORE_SCHEMA_VERSION = 1;
const collectionNames = [
  'tasks', 'applications', 'memoryNodes', 'memoryEdges', 'captureItems', 'people', 'documents', 'journalEntries',
  'habits', 'goals', 'subscriptions', 'watchlist', 'auditLog', 'openClawEvents', 'openClawReplies', 'dashboardTurns',
];
const entitySchema = z.object({ id: z.string().min(1) }).passthrough();
export const storeSchema = z.object({
  _schemaVersion: z.literal(STORE_SCHEMA_VERSION),
  tasks: z.array(entitySchema),
  applications: z.array(entitySchema),
  memoryNodes: z.array(entitySchema),
  memoryEdges: z.array(entitySchema),
  captureItems: z.array(entitySchema),
  people: z.array(entitySchema),
  documents: z.array(entitySchema),
  journalEntries: z.array(entitySchema),
  habits: z.array(entitySchema),
  goals: z.array(entitySchema),
  subscriptions: z.array(entitySchema),
  watchlist: z.array(entitySchema),
  auditLog: z.array(entitySchema),
  openClawEvents: z.array(entitySchema),
  openClawReplies: z.array(entitySchema),
  dashboardTurns: z.array(entitySchema),
}).passthrough();

export function uid() {
  return randomUUID();
}

export function day(offset) {
  return new Date(Date.now() + offset * 86_400_000).toISOString();
}

export function dateOnly(offset) {
  return day(offset).slice(0, 10);
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function sanitizePlacementRole(app) {
  const role = normalizeText(app.role);
  if (role && !/^\d{4}-\d{2}-\d{2}$/.test(role) && !/^[\d/.-]+$/.test(role)) return role;
  if (/interview/i.test(app.status || '')) return 'Interview';
  if (/oa|assessment/i.test(app.status || '')) return 'Assessment';
  return 'Unknown role';
}

function sanitizePlacementCompany(company) {
  const text = normalizeText(company);
  if (!text) return 'Unknown company';
  const match = text.match(/^(.+?)(?:\s+(?:interview|application|offer|oa|assessment|recruiter|deadline|applied|selected|confirmed|scheduled|update|your)\b.*)$/i);
  return normalizeText(match?.[1] || text) || 'Unknown company';
}

function mergeStringList(...lists) {
  return [...new Set(lists.flat().map((value) => normalizeText(value)).filter(Boolean))];
}

function mergeArrayObjects(...lists) {
  return [...new Map(lists.flat().filter(Boolean).map((item) => [JSON.stringify(item), item])).values()];
}

export function applicationIdentity(application) {
  const externalId = normalizeText(application.externalApplicationId || application.externalId);
  if (externalId) return `external:${externalId.toLowerCase()}`;
  const company = sanitizePlacementCompany(application.company).toLowerCase();
  const role = sanitizePlacementRole(application).toLowerCase();
  const cycle = normalizeText(application.applicationCycle || application.sourceReference || 'default').toLowerCase();
  return `structured:${company}:${role}:${cycle}`;
}

function mergeApplications(primary, secondary) {
  const primaryTime = new Date(primary.updatedAt || 0).getTime();
  const secondaryTime = new Date(secondary.updatedAt || 0).getTime();
  const newer = secondaryTime > primaryTime ? secondary : primary;
  const older = newer === primary ? secondary : primary;
  return {
    ...older,
    ...newer,
    company: sanitizePlacementCompany(newer.company || older.company),
    role: sanitizePlacementRole(newer.role ? newer : older),
    status: newer.status || older.status,
    deadline: newer.deadline || older.deadline,
    dateApplied: newer.dateApplied || older.dateApplied,
    portalUrl: newer.portalUrl || older.portalUrl,
    oaDate: newer.oaDate || older.oaDate,
    interviewDate: newer.interviewDate || older.interviewDate,
    notes: mergeStringList([older.notes], [newer.notes]).join('\n'),
    sourceEmails: mergeStringList(older.sourceEmails || [], newer.sourceEmails || []),
    rounds: mergeArrayObjects(older.rounds || [], newer.rounds || []),
    statusHistory: mergeArrayObjects(older.statusHistory || [], newer.statusHistory || []),
    updatedAt: newer.updatedAt || older.updatedAt,
  };
}

export function normalizeApplications(applications = []) {
  const merged = new Map();
  for (const raw of applications) {
    const app = { ...raw, company: sanitizePlacementCompany(raw.company), role: sanitizePlacementRole(raw) };
    const key = applicationIdentity(app);
    const existing = merged.get(key);
    merged.set(key, existing ? mergeApplications(existing, app) : app);
  }
  return [...merged.values()];
}

export function migrateStore(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Object.assign(new Error('Store root must be an object'), { code: 'STORE_INVALID' });
  const version = Number(input._schemaVersion || 0);
  if (version > STORE_SCHEMA_VERSION) throw Object.assign(new Error(`Store schema ${version} is newer than supported schema ${STORE_SCHEMA_VERSION}`), { code: 'STORE_VERSION_UNSUPPORTED' });
  const migrated = { ...input };
  for (const name of collectionNames) if (!Array.isArray(migrated[name])) migrated[name] = [];
  migrated.applications = normalizeApplications(migrated.applications);
  migrated._schemaVersion = STORE_SCHEMA_VERSION;
  return storeSchema.parse(migrated);
}

export function createDefaultStore() {
  return migrateStore({
    tasks: [
      { id: uid(), title: 'Follow up with recruiter', category: 'placements', status: 'todo', priority: 5, dueDate: dateOnly(2), notes: 'Check timeline' },
      { id: uid(), title: 'Log leg day and creatine', category: 'gym', status: 'doing', priority: 2, dueDate: dateOnly(0) },
    ],
    applications: [
      { id: uid(), company: 'TCS', role: 'Developer', source: 'email-detected', status: 'Interview R1', deadline: dateOnly(3), dateApplied: dateOnly(-7), portalUrl: 'https://example.com/tcs', oaDate: dateOnly(1), interviewDate: dateOnly(5), notes: 'Recruiter: Priya', sourceEmails: ['offer@tcs.example'], updatedAt: day(-1), rounds: [{ roundNumber: 1, type: 'technical', scheduledAt: dateOnly(5), result: 'pending', source: 'email-detected' }], statusHistory: [{ status: 'Interview R1', timestamp: day(-1), source: 'email-detected', note: 'Recruiter confirmed first round.' }] },
      { id: uid(), company: 'Infosys', role: 'System Engineer', source: 'manual', status: 'Applied', deadline: dateOnly(6), dateApplied: dateOnly(-3), portalUrl: 'https://example.com/infosys', updatedAt: day(-2), rounds: [], statusHistory: [{ status: 'Applied', timestamp: day(-3), source: 'manual' }] },
    ],
    memoryNodes: [
      { id: 'm1', kind: 'semantic', title: 'Placement focus', content: 'Deadline-aware placement tracking is a core need.', eventAt: day(-30), ingestedAt: day(-29), tags: ['placements'] },
      { id: 'm2', kind: 'procedural', title: 'Urgency preference', content: 'Placement deadlines and recruiter messages are high priority.', eventAt: day(-20), ingestedAt: day(-19), tags: ['preference'] },
    ],
    memoryEdges: [{ id: 'e1', from: 'm2', to: 'm1', label: 'prioritizes' }],
    captureItems: [{ id: uid(), content: 'Ask referral about timeline', capturedAt: day(0), source: 'voice', triage: 'unsorted' }],
    people: [{ id: uid(), name: 'Priya Sharma', tag: 'recruiter', linkedCompany: 'TCS', lastContacted: dateOnly(-1), notes: 'Concise email updates.', photo: '' }],
    documents: [{ id: uid(), title: 'Resume v3', type: 'resume', version: 'v3', relatedApplicationId: '', uploadedAt: day(-3), extractedText: 'Tailored resume for placements.' }],
    journalEntries: [{ id: uid(), content: 'Felt productive today.', createdAt: day(-1) }],
    habits: [{ id: uid(), name: 'Read 20 minutes', cadence: 'daily', streak: 6, longestStreak: 11 }],
    goals: [{ id: uid(), title: 'Land a placement offer', timeframe: 'semester', status: 'active', description: 'Move every active application forward each week.' }],
    subscriptions: [{ id: uid(), name: 'Spotify', amount: 120, cycle: 'monthly', renewalDate: dateOnly(4), category: 'media' }],
    watchlist: [{ id: uid(), title: 'System design interview prep', type: 'book', status: 'in-progress', tags: ['placements'] }],
    auditLog: [{ id: uid(), timestamp: day(-1), action: 'Initialized default assistant store', tier: 0, status: 'logged', reason: 'Seeded local-first workspace.' }],
    openClawEvents: [], openClawReplies: [], dashboardTurns: [],
  });
}

function timestamp() {
  return new Date().toISOString().replaceAll(':', '').replaceAll('-', '').replace('.', '-');
}

export class StoreRepository {
  constructor(options) {
    this.dataDir = options.dataDir;
    this.storeFile = options.storeFile || path.join(options.dataDir, 'store.json');
    this.backupDir = options.backupDir;
    this.queue = Promise.resolve();
  }

  async backup(label = 'store') {
    await fs.mkdir(this.backupDir, { recursive: true });
    try {
      await fs.access(this.storeFile);
      const destination = path.join(this.backupDir, `${label}-${timestamp()}-${randomUUID().slice(0, 8)}.json`);
      await fs.copyFile(this.storeFile, destination);
      return destination;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async read() {
    await fs.mkdir(this.dataDir, { recursive: true });
    let raw;
    try {
      raw = await fs.readFile(this.storeFile, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const created = createDefaultStore();
      await this.write(created, { backup: false });
      return created;
    }
    try {
      return migrateStore(JSON.parse(raw));
    } catch (error) {
      const recoveryPath = await this.backup('corrupt-store');
      const wrapped = new Error(`Store validation failed. Original data was preserved and copied to ${recoveryPath || 'the backup directory'}.`);
      wrapped.code = 'STORE_CORRUPT';
      wrapped.cause = error;
      throw wrapped;
    }
  }

  async write(store, options = {}) {
    const validated = migrateStore(store);
    await fs.mkdir(this.dataDir, { recursive: true });
    if (options.backup !== false) await this.backup('store');
    const temporary = `${this.storeFile}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(validated, null, 2), { mode: 0o600 });
    await fs.rename(temporary, this.storeFile);
    return validated;
  }

  update(mutator) {
    const operation = this.queue.then(async () => {
      const current = await this.read();
      const mutation = await mutator(current);
      const nextStore = mutation?.store || mutation;
      await this.write(nextStore);
      return mutation?.result;
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }
}
