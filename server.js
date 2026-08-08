import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppService } from './backend/app-service.js';
import { memoryProjection, normalizeMemorySearchResult } from './backend/memory-projection.js';
import { openClawAdapter } from './backend/openclaw-adapter.js';
import { dateOnly, day, StoreRepository, uid } from './backend/store-repository.js';
import { loadOrCreateInternalToken, secretMatches } from './backend/local-auth.js';
import { createDashboardTurnService } from './backend/dashboard-turn-service.js';
import { applyReplyPatch } from './backend/reply-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, 'data');
const storeFile = path.join(dataDir, 'store.json');
const backupDir = path.join(__dirname, 'backups');
const distDir = path.join(__dirname, 'dist');
const MAX_BODY_BYTES = Number(process.env.MAX_REQUEST_BODY_BYTES || 1_048_576);
const dashboardSessionToken = randomBytes(32).toString('hex');
const internalToken = process.env.DUME_INTERNAL_TOKEN || loadOrCreateInternalToken(dataDir);
const dashboardCookieName = 'dume_session';
const storeRepository = new StoreRepository({ dataDir, storeFile, backupDir });

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const ensureStore = () => storeRepository.read();
const saveStore = (store) => storeRepository.write(store);
const updateStoredStore = (mutator) => storeRepository.update(mutator);
const appService = createAppService({ readStore: ensureStore, updateStore: updateStoredStore });
const dashboardTurnService = createDashboardTurnService({
  readStore: ensureStore,
  updateStore: updateStoredStore,
  adapter: openClawAdapter,
  onMemoryChange: async () => {
    await openClawAdapter.reindexMemory();
    memoryProjection.invalidate();
  },
});

function bearerToken(req) {
  const header = String(req.headers.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7) : '';
}

function dashboardRequestIsTrusted(req) {
  const cookie = String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${dashboardCookieName}=`));
  const token = cookie?.slice(dashboardCookieName.length + 1);
  if (!secretMatches(token, dashboardSessionToken)) return false;
  const origin = req.headers.origin;
  const host = String(req.headers.host || '');
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && parsed.host === host && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function synthesizeBriefing(store) {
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

function searchStore(store, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rows = [];
  const push = (kind, title, meta, id, href) => rows.push({ kind, title, meta, id, href });

  store.tasks.forEach((task) => push('Task', task.title, `${task.category} · ${task.priority}`, task.id, 'tasks'));
  store.applications.forEach((app) => push('Placement', `${app.company} · ${app.role}`, app.status, app.id, 'placements'));
  store.people.forEach((person) => push('Person', person.name, person.tag, person.id, 'people'));
  store.documents.forEach((doc) => push('Document', doc.title, doc.version || doc.type, doc.id, 'documents'));
  store.memoryNodes.forEach((node) => push('Memory', node.title, node.kind, node.id, 'memory'));
  store.journalEntries.forEach((entry) => push('Journal', entry.content.slice(0, 60), entry.createdAt, entry.id, 'journal'));
  store.captureItems.forEach((item) => push('Capture', item.content, item.triage, item.id, 'capture'));

  return rows.filter((row) => `${row.kind} ${row.title} ${row.meta}`.toLowerCase().includes(q)).slice(0, 12);
}

function connectorStatusFromEnv() {
  const connectors = [
    ['openclaw', 'OpenClaw gateway', process.env.OPENCLAW_URL || 'http://127.0.0.1:18789'],
    ['todoist', 'Todoist', process.env.TODOIST_TOKEN],
    ['calendar', 'Google Calendar', process.env.GOOGLE_CALENDAR_TOKEN],
    ['email', 'AgentMail', process.env.AGENTMAIL_ADDRESS],
    ['browser', 'Browser automation', process.env.BROWSER_PROFILE_PATH],
  ];

  return connectors.map(([key, label, value]) => ({
    key,
    label,
    state: value ? 'connected' : 'stub',
    detail: value ? 'configured' : 'not configured yet',
  }));
}

function openClawChannelsFromStore(store) {
  const configuredChannels = (process.env.OPENCLAW_CHANNELS || 'telegram,whatsapp,discord')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return configuredChannels.map((channel) => {
    const matches = [...(store.openClawEvents || [])].filter((event) => event.channel === channel);
    const lastEvent = matches.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime())[0];
    return {
      key: channel,
      label: channel[0].toUpperCase() + channel.slice(1),
      state: lastEvent || process.env[`OPENCLAW_${channel.toUpperCase()}_CONNECTED`] ? 'connected' : 'stub',
      detail: lastEvent ? `Last event from ${channel}` : 'awaiting inbound event',
      lastMessageAt: lastEvent?.receivedAt,
    };
  });
}

function suggestOpenClawTriage(event) {
  const text = `${event.content} ${event.sender || ''} ${event.channel}`.toLowerCase();

  if (/(placement|interview|oa|assessment|recruiter|deadline|apply|applied|portal)/.test(text)) {
    return {
      suggestedKind: 'placement',
      suggestedTitle: event.content.slice(0, 72),
      suggestedReason: 'Looks placement-related from the wording.',
    };
  }

  if (/(todo|task|follow up|remind|remember|call|reply|send|nudge|deadline)/.test(text)) {
    return {
      suggestedKind: 'task',
      suggestedTitle: event.content.slice(0, 72),
      suggestedReason: 'Looks actionable and should become a task.',
    };
  }

  if (/(journal|diary|today i|felt|reflection|note to self|mood)/.test(text)) {
    return {
      suggestedKind: 'journal',
      suggestedTitle: 'Reflection capture',
      suggestedReason: 'Reads like a personal journal entry.',
    };
  }

  return {
    suggestedKind: 'memory',
    suggestedTitle: event.content.slice(0, 72),
    suggestedReason: 'Default to semantic memory when the intent is unclear.',
  };
}

function applyTriageAcceptance(store, eventId, target) {
  const now = new Date().toISOString();
  const event = (store.openClawEvents || []).find((item) => item.id === eventId);
  if (!event) {
    return { store, event: null };
  }

  const suggestedTarget = target || event.suggestedKind || suggestOpenClawTriage(event).suggestedKind;
  let nextStore = {
    ...store,
    openClawEvents: (store.openClawEvents || []).map((item) => item.id === eventId ? { ...item, triageStatus: 'accepted', triagedAt: now, suggestedKind: suggestedTarget } : item),
  };

  if (suggestedTarget === 'task') {
    nextStore = {
      ...nextStore,
      tasks: [{ id: uid(), title: event.content.slice(0, 96), category: event.channel === 'telegram' ? 'personal' : 'misc', status: 'todo', priority: 3, notes: `From OpenClaw ${event.channel}` }, ...nextStore.tasks],
    };
  }

  if (suggestedTarget === 'journal') {
    nextStore = {
      ...nextStore,
      journalEntries: [{ id: uid(), content: event.content, createdAt: now }, ...nextStore.journalEntries],
    };
  }

  if (suggestedTarget === 'memory') {
    nextStore = {
      ...nextStore,
      memoryNodes: [{ id: uid(), kind: 'semantic', title: event.content.slice(0, 48), content: event.content, eventAt: now, ingestedAt: now, tags: [event.channel] }, ...nextStore.memoryNodes],
    };
  }

  if (suggestedTarget === 'placement') {
    const companyMatch = event.content.match(/\b([A-Z][A-Z0-9&.-]{1,}|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/);
    const company = companyMatch?.[1] || 'Unknown company';
    nextStore = {
      ...nextStore,
      applications: [{ id: uid(), company, role: 'Follow-up', source: 'manual', status: 'Applied', notes: `Captured from OpenClaw ${event.channel}: ${event.content}`, updatedAt: now, rounds: [], statusHistory: [{ status: 'Applied', timestamp: now, source: 'manual', note: `Captured from OpenClaw ${event.channel}` }] }, ...nextStore.applications],
    };
  }

  nextStore = {
    ...nextStore,
    auditLog: [{ id: uid(), timestamp: now, action: `Accepted OpenClaw triage as ${suggestedTarget}`, tier: 1, status: 'logged', reason: event.content }, ...nextStore.auditLog].slice(0, 100),
  };

  return { store: nextStore, event: { ...event, triageStatus: 'accepted', triagedAt: now, suggestedKind: suggestedTarget } };
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function toDateOnly(value) {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10);
}

function extractDate(text) {
  const normalized = normalizeText(text);
  const monthNames = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';
  const patterns = [
    /\b\d{4}-\d{2}-\d{2}\b/,
    /\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/,
    new RegExp(`\\b${monthNames}\\.?\\s+\\d{1,2}(?:,?\\s*\\d{4})?\\b`, 'i'),
    new RegExp(`\\b\\d{1,2}\\s+${monthNames}\\.? (?:\\d{4})?\\b`, 'i'),
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const candidate = match[0].includes(',') || /\d{4}$/.test(match[0]) ? match[0] : `${match[0]} ${new Date().getFullYear()}`;
    const parsed = new Date(candidate.replace(/\s+/g, ' '));
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }

  return undefined;
}

function inferPlacementSignal(event) {
  const text = normalizeText([event.subject, event.body, event.content, event.sender, event.from].filter(Boolean).join(' '));
  if (!text) return null;

  const companyMatch = text.match(/\bapplied to\s+(.+?)(?:\s+(?:for|as|role|position|on)\b|[.,;]|$)/i)
    || text.match(/^(?:your\s+)?([A-Z][A-Za-z0-9&.-]+(?:\s+[A-Z][A-Za-z0-9&.-]+)*)\s+(?:interview|application|offer|oa|assessment|recruiter|deadline|applied|selected|confirmed|scheduled|update)\b/i)
    || text.match(/\b(?:from|at)\s+([A-Z][A-Za-z0-9&.-]+(?:\s+[A-Z][A-Za-z0-9&.-]+)*)/i)
    || text.match(/^([A-Z][A-Za-z0-9&.-]+(?:\s+[A-Z][A-Za-z0-9&.-]+)*)/);
  const company = normalizeText(companyMatch?.[1] || companyMatch?.[0] || '').replace(/^applied to\s+/i, '');

  const roleMatch = text.match(/\bfor\s+([A-Za-z][A-Za-z0-9&.,'\-/ ]+?)(?:\s+(?:role|position)\b|[.,;]|$)/i) || text.match(/\brole[:\- ]+([A-Za-z][A-Za-z0-9&.,'\-/ ]+?)(?:[.,;]|$)/i);
  let role = normalizeText(roleMatch?.[1] || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(role) || /^[\d/.-]+$/.test(role)) role = '';

  let status = '';
  if (/offer\s+received|got\s+an\s+offer/i.test(text)) status = 'Offer Received';
  else if (/offer\s+accepted/i.test(text)) status = 'Offer Accepted';
  else if (/offer\s+declined/i.test(text)) status = 'Offer Declined';
  else if (/rejected|not\s+selected/i.test(text)) status = 'Rejected';
  else if (/withdrawn|withdrew/i.test(text)) status = 'Withdrawn';
  else if (/oa|online\s+assessment|assessment/i.test(text) && /scheduled|date|on/i.test(text)) status = 'OA/Test Scheduled';
  else if (/oa|online\s+assessment|assessment/i.test(text) && /completed|done/i.test(text)) status = 'OA Completed';
  else if (/interview/i.test(text) && /round\s*3|r3|third\s+round/i.test(text)) status = 'Interview R3+';
  else if (/interview/i.test(text) && /round\s*2|r2|second\s+round/i.test(text)) status = 'Interview R2';
  else if (/interview/i.test(text) && /round\s*1|r1|first\s+round/i.test(text)) status = 'Interview R1';
  else if (/interview/i.test(text) && /scheduled|confirmed|date/i.test(text)) status = 'Interview R1';
  else if (/applied|application\s+received|submitted/i.test(text)) status = 'Applied';

  const date = extractDate(text);
  const roundMatch = text.match(/\b(?:round\s*|r)(\d+)\b/i);
  const roundNumber = roundMatch ? Number(roundMatch[1]) : undefined;
  const roundType = /technical/i.test(text) ? 'technical' : /hr/i.test(text) ? 'hr' : /managerial/i.test(text) ? 'managerial' : /oa|assessment/i.test(text) ? 'oa' : /interview/i.test(text) ? 'interview' : '';
  const source = event.channel === 'email' ? 'email-detected' : event.channel === 'referral' ? 'referral' : 'manual';
  const sourceEmail = event.from || event.sender || '';
  const portalUrl = event.content.match(/https?:\/\/[^\s)]+/i)?.[0] || '';

  const signal = {
    company,
    role,
    status,
    source,
    sourceEmail,
    portalUrl,
    note: event.subject || event.body || event.content,
    round: roundType || roundNumber ? {
      roundNumber,
      type: roundType || 'interview',
      status: status || 'pending',
      scheduledAt: date,
      result: /rejected/i.test(text) ? 'rejected' : /cleared|passed|selected|accepted/i.test(text) ? 'cleared' : 'pending',
      notes: event.subject || event.body || '',
      source,
    } : null,
    deadline: /deadline|apply by|before/i.test(text) ? date : undefined,
    oaDate: /oa|online\s+assessment|assessment/i.test(text) ? date : undefined,
    interviewDate: /interview/i.test(text) ? date : undefined,
    dateApplied: /applied|submitted/i.test(text) ? date : undefined,
  };

  const hasUsefulSignal = Boolean(signal.company || signal.role || signal.status || signal.round || signal.deadline || signal.oaDate || signal.interviewDate || signal.dateApplied || signal.portalUrl);
  return hasUsefulSignal ? signal : null;
}

function upsertPlacementFromSignal(store, signal, event) {
  if (!signal?.company) return { store, application: null };

  const now = new Date().toISOString();
  const companyKey = signal.company.toLowerCase();
  const applications = [...store.applications];
  const index = applications.findIndex((item) => item.company.toLowerCase() === companyKey);
  const existing = index >= 0 ? applications[index] : null;
  const previousStatus = existing?.status;
  const nextStatus = signal.status || existing?.status || 'Applied';
  const currentRounds = existing?.rounds || [];
  const nextRound = signal.round;
  const mergedRounds = nextRound ? [
    ...currentRounds.filter((round) => !(round.roundNumber === nextRound.roundNumber && round.type === nextRound.type && round.scheduledAt === nextRound.scheduledAt)),
    nextRound,
  ] : currentRounds;
  const nextHistory = [
    ...(existing?.statusHistory || []),
    ...((nextStatus !== previousStatus || !existing || nextRound) ? [{ status: nextStatus, timestamp: now, source: signal.source, note: signal.note }] : []),
  ];

  const nextApplication = existing ? {
    ...existing,
    role: signal.role || existing.role,
    status: nextStatus,
    deadline: signal.deadline || existing.deadline,
    dateApplied: signal.dateApplied || existing.dateApplied,
    portalUrl: signal.portalUrl || existing.portalUrl,
    oaDate: signal.oaDate || existing.oaDate,
    interviewDate: signal.interviewDate || existing.interviewDate,
    notes: signal.note ? (existing.notes ? `${existing.notes}\n${signal.note}` : signal.note) : existing.notes,
    sourceEmails: signal.sourceEmail ? [...new Set([...(existing.sourceEmails || []), signal.sourceEmail])] : existing.sourceEmails,
    updatedAt: now,
    rounds: mergedRounds,
    statusHistory: nextHistory,
  } : {
    id: uid(),
    company: signal.company,
    role: signal.role || 'Unknown role',
    source: signal.source,
    status: nextStatus,
    deadline: signal.deadline,
    dateApplied: signal.dateApplied,
    portalUrl: signal.portalUrl,
    oaDate: signal.oaDate,
    interviewDate: signal.interviewDate,
    notes: signal.note || '',
    sourceEmails: signal.sourceEmail ? [signal.sourceEmail] : [],
    updatedAt: now,
    rounds: mergedRounds,
    statusHistory: [{ status: nextStatus, timestamp: now, source: signal.source, note: signal.note }],
  };

  if (existing && index >= 0) {
    applications[index] = nextApplication;
  } else {
    applications.unshift(nextApplication);
  }

  return {
    store: {
      ...store,
      applications,
      auditLog: [{ id: uid(), timestamp: now, action: `Updated placement tracker from ${signal.source}`, tier: 1, status: 'logged', reason: `${signal.company}${signal.status ? ` · ${signal.status}` : ''}` }, ...store.auditLog].slice(0, 100),
    },
    application: nextApplication,
  };
}

function ingestPlacementFromInbound(store, event) {
  const signal = inferPlacementSignal(event);
  if (!signal) return { store, application: null, signal: null };
  const result = upsertPlacementFromSignal(store, signal, event);
  return { ...result, signal };
}

function inboundEventSignature(event) {
  return normalizeText([event.channel, event.direction, event.kind, event.sender || event.from, event.target, event.subject, event.body, event.content].filter(Boolean).join(' | ')).toLowerCase();
}

function findDuplicateInboundEvent(store, event) {
  const externalId = normalizeText(event.externalId || event.messageId);
  const eventTime = new Date(event.receivedAt || Date.now()).getTime();
  return (store.openClawEvents || []).find((existing) => {
    if (existing.channel !== event.channel || existing.direction !== event.direction) return false;

    const existingExternalId = normalizeText(existing.externalId || existing.messageId);
    if (externalId && existingExternalId && externalId === existingExternalId) return true;

    if (existing.sender !== event.sender || existing.from !== event.from) return false;
    if (existing.subject !== event.subject || existing.body !== event.body || existing.content !== event.content) return false;
    const existingTime = new Date(existing.receivedAt || 0).getTime();
    if (!Number.isFinite(existingTime) || !Number.isFinite(eventTime)) return false;
    return Math.abs(eventTime - existingTime) <= 15 * 60 * 1000 && inboundEventSignature(existing) === inboundEventSignature(event);
  });
}

async function recordInboundEvent(store, event, auditReason, capturePrefix) {
  const duplicate = findDuplicateInboundEvent(store, event);
  if (duplicate) {
    return {
      store,
      event: { ...duplicate, ...suggestOpenClawTriage(duplicate), triageStatus: duplicate.triageStatus || 'suggested', placementMatched: Boolean(duplicate.placementMatched) },
      duplicate: true,
    };
  }

  const suggestion = suggestOpenClawTriage(event);
  const placement = ingestPlacementFromInbound(store, event);
  const now = new Date().toISOString();
  const nextStore = {
    ...placement.store,
    openClawEvents: [{ ...event, ...suggestion, triageStatus: 'suggested', placementMatched: Boolean(placement.application) }, ...(placement.store.openClawEvents || [])].slice(0, 100),
    captureItems: event.content ? [{ id: uid(), content: `${capturePrefix}: ${event.content}`, capturedAt: event.receivedAt, source: capturePrefix, triage: 'unsorted', resolvedTo: event.id }, ...placement.store.captureItems] : placement.store.captureItems,
    auditLog: [{ id: uid(), timestamp: now, action: auditReason, tier: 0, status: 'logged', reason: event.content || 'No content supplied.' }, ...placement.store.auditLog].slice(0, 100),
  };

  return { store: nextStore, event: { ...event, ...suggestion, triageStatus: 'suggested', placementMatched: Boolean(placement.application) }, duplicate: false };
}

function buildReplyDraft(event) {
  const text = `${event.content} ${event.sender || ''} ${event.channel}`.toLowerCase();

  if (/(placement|interview|oa|assessment|recruiter|deadline|apply|applied|portal)/.test(text)) {
    return `Thanks, I saw this. I’ll review and follow up shortly.`;
  }

  if (/(todo|task|follow up|remind|remember|call|reply|send|nudge|deadline)/.test(text)) {
    return `Got it. I’ve noted this and will handle it.`;
  }

  if (event.content.includes('?')) {
    return `Thanks for the message. I’ll check and get back to you.`;
  }

  return `Noted. Thanks for the update.`;
}

function approveReplyDraftOnServer(store, replyId) {
  const now = new Date().toISOString();
  const reply = (store.openClawReplies || []).find((item) => item.id === replyId);
  if (!reply) {
    return { store, reply: null, error: 'Reply not found' };
  }

  const nextStore = {
    ...store,
    openClawReplies: (store.openClawReplies || []).map((item) => item.id === replyId ? { ...item, status: 'approved', approvedAt: now, updatedAt: now } : item),
    auditLog: [{ id: uid(), timestamp: now, action: 'Approved OpenClaw reply', tier: 2, status: 'approved', reason: reply.draftContent }, ...store.auditLog].slice(0, 100),
  };

  return { store: nextStore, reply: { ...reply, status: 'approved', approvedAt: now, updatedAt: now }, error: null };
}

async function sendApprovedReply(store, replyId) {
  const reply = (store.openClawReplies || []).find((item) => item.id === replyId);
  if (!reply) {
    return { store, reply: null, error: 'Reply not found' };
  }

  if (reply.status !== 'approved') {
    return { store, reply: null, error: 'Reply must be approved before sending' };
  }

  const now = new Date().toISOString();
  try {
    if (!reply.target) {
      return { store, reply: null, error: 'Reply target is missing' };
    }

    await openClawAdapter.sendApprovedMessage({ channel: reply.channel, target: reply.target, message: reply.draftContent });

    const nextStore = {
      ...store,
      openClawReplies: (store.openClawReplies || []).map((item) => item.id === replyId ? { ...item, status: 'sent', sentAt: now, updatedAt: now } : item),
      openClawEvents: [{ id: uid(), channel: reply.channel, direction: 'outbound', kind: 'message', sender: 'assistant', target: reply.target, content: reply.draftContent, receivedAt: now, externalId: '' }, ...(store.openClawEvents || [])].slice(0, 100),
      auditLog: [{ id: uid(), timestamp: now, action: `Sent OpenClaw reply on ${reply.channel}`, tier: 2, status: 'approved', reason: reply.draftContent }, ...store.auditLog].slice(0, 100),
    };

    return { store: nextStore, reply: { ...reply, status: 'sent', sentAt: now, updatedAt: now }, error: null };
  } catch (error) {
    return { store, reply: null, error: error instanceof Error ? error.message : 'Failed to send reply' };
  }
}

async function readBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw Object.assign(new Error('Request body is too large'), { code: 'BODY_TOO_LARGE', statusCode: 413 });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    throw Object.assign(new Error('Request body must be valid JSON'), { code: 'INVALID_JSON', statusCode: 400 });
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendError(res, error) {
  const statusCode = error?.statusCode || (error?.code === 'NOT_FOUND' ? 404 : ['VALIDATION_ERROR', 'PATH_NOT_ALLOWED', 'INVALID_MESSAGE', 'INVALID_QUERY'].includes(error?.code) ? 400 : 500);
  sendJson(res, statusCode, {
    error: statusCode >= 500 ? 'Internal server error' : error.message,
    code: error?.code || 'INTERNAL_ERROR',
  });
}

async function serveStatic(req, res) {
  if (req.url === '/' || req.url === '/index.html') {
    const file = path.join(distDir, 'index.html');
    const html = await fs.readFile(file, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return true;
  }

  const clean = req.url?.split('?')[0] ?? '/';
  const filePath = path.join(distDir, clean);
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath);
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    const file = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(file);
    return true;
  } catch {
    return false;
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const host = String(req.headers.host || '');
    const hostName = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostName)) {
      sendJson(res, 403, { error: 'Dum-E only accepts loopback hosts', code: 'LOOPBACK_ONLY' });
      return;
    }

    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
      res.setHeader('Set-Cookie', `${dashboardCookieName}=${dashboardSessionToken}; HttpOnly; SameSite=Strict; Path=/`);
    }

    if (url.pathname.startsWith('/api/internal/mcp/') && !secretMatches(bearerToken(req), internalToken)) {
      sendJson(res, 401, { error: 'MCP authentication required', code: 'UNAUTHORIZED' });
      return;
    }

    if (url.pathname === '/api/agentmail/inbound' && req.method === 'POST') {
      if (!process.env.DUME_WEBHOOK_TOKEN) {
        sendJson(res, 503, { error: 'DUME_WEBHOOK_TOKEN is not configured', code: 'WEBHOOK_AUTH_NOT_CONFIGURED' });
        return;
      }
      if (!secretMatches(bearerToken(req), process.env.DUME_WEBHOOK_TOKEN)) {
        sendJson(res, 401, { error: 'Webhook authentication required', code: 'UNAUTHORIZED' });
        return;
      }
    } else if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method || '') && !url.pathname.startsWith('/api/internal/mcp/') && !dashboardRequestIsTrusted(req)) {
      sendJson(res, 403, { error: 'Trusted dashboard session and same-origin request required', code: 'CSRF_REJECTED' });
      return;
    }

  if (url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/store' && req.method === 'GET') {
    const store = await ensureStore();
    sendJson(res, 200, store);
    return;
  }

  if (url.pathname === '/api/store' && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Whole-store writes are disabled; use focused resource endpoints', code: 'FOCUSED_MUTATION_REQUIRED' });
    return;
  }

  if (url.pathname === '/api/briefing' && req.method === 'GET') {
    const store = await ensureStore();
    sendJson(res, 200, { briefing: synthesizeBriefing(store) });
    return;
  }

  if (url.pathname === '/api/search' && req.method === 'GET') {
    const store = await ensureStore();
    sendJson(res, 200, searchStore(store, url.searchParams.get('q') || ''));
    return;
  }

  if (url.pathname === '/api/integrations' && req.method === 'GET') {
    const openclaw = await openClawAdapter.getStatus();
    sendJson(res, 200, [{ key: 'openclaw', label: 'OpenClaw gateway', state: openclaw.reachable ? 'connected' : 'offline', detail: openclaw.detail }, ...connectorStatusFromEnv().filter((item) => item.key !== 'openclaw')]);
    return;
  }

  if (url.pathname === '/api/openclaw/status' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getStatus());
    return;
  }

  if (url.pathname === '/api/openclaw/health' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getHealth());
    return;
  }

  if (url.pathname === '/api/openclaw/agent' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getAgentInfo());
    return;
  }

  if (url.pathname === '/api/openclaw/sessions' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.listSessions(Number(url.searchParams.get('limit') || 20)));
    return;
  }

  if (url.pathname === '/api/openclaw/activity' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getRecentActivity(Number(url.searchParams.get('limit') || 10)));
    return;
  }

  if (url.pathname === '/api/openclaw/usage' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getUsageSummary());
    return;
  }

  if (url.pathname === '/api/openclaw/mcp/status' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getMcpStatus());
    return;
  }

  if (url.pathname === '/api/openclaw/turns' && req.method === 'GET') {
    sendJson(res, 200, await dashboardTurnService.list());
    return;
  }

  if (url.pathname.match(/^\/api\/openclaw\/turns\/[^/]+$/) && req.method === 'GET') {
    sendJson(res, 200, await dashboardTurnService.get(url.pathname.split('/')[4]));
    return;
  }

  if (url.pathname === '/api/openclaw/turn' && req.method === 'POST') {
    const body = await readBody(req);
    const turn = await dashboardTurnService.start(body);
    sendJson(res, turn.state === 'queued' ? 202 : 200, turn);
    return;
  }

  if (url.pathname === '/api/openclaw/memory/status' && req.method === 'GET') {
    sendJson(res, 200, await openClawAdapter.getMemoryStatus());
    return;
  }

  if (url.pathname === '/api/openclaw/memory/documents' && req.method === 'GET') {
    const projection = await memoryProjection.getProjection();
    sendJson(res, 200, { generatedAt: projection.generatedAt, fileCount: projection.fileCount, entryCount: projection.entryCount, files: projection.files });
    return;
  }

  if (url.pathname === '/api/openclaw/memory/projection' && req.method === 'GET') {
    sendJson(res, 200, await memoryProjection.getProjection());
    return;
  }

  if (url.pathname === '/api/openclaw/memory/document' && req.method === 'GET') {
    sendJson(res, 200, await memoryProjection.readDocument(url.searchParams.get('path') || ''));
    return;
  }

  if (url.pathname === '/api/openclaw/memory/search' && req.method === 'GET') {
    const result = await openClawAdapter.searchMemory(url.searchParams.get('q') || '', { limit: Number(url.searchParams.get('limit') || 10) });
    sendJson(res, 200, { query: result.query, results: result.results.map(normalizeMemorySearchResult).filter(Boolean) });
    return;
  }

  if (url.pathname === '/api/openclaw/memory/reindex' && req.method === 'POST') {
    const status = await openClawAdapter.reindexMemory();
    memoryProjection.invalidate();
    sendJson(res, 200, status);
    return;
  }

  if (url.pathname === '/api/openclaw/memory/request' && req.method === 'POST') {
    const body = await readBody(req);
    const action = body?.action;
    const content = String(body?.content || '').trim();
    if (!['remember', 'forget', 'correct'].includes(action)) throw Object.assign(new Error('Memory action must be remember, forget, or correct'), { code: 'VALIDATION_ERROR' });
    if (!content || content.length > 8_000) throw Object.assign(new Error('Memory request must contain 1-8000 characters'), { code: 'VALIDATION_ERROR' });
    if ((action === 'forget' || action === 'correct') && body?.confirmed !== true) throw Object.assign(new Error('Forget and correction requests require explicit confirmation'), { code: 'VALIDATION_ERROR' });
    const prompts = {
      remember: `Akash explicitly asked you to remember the following information. Evaluate it according to the workspace memory rules. Update the appropriate daily or long-term memory file. Preserve existing content and avoid duplicates.\n\nInformation:\n${content}`,
      forget: `Akash explicitly confirmed this forget request. Apply the workspace privacy and memory rules carefully. Remove or correct only the directly relevant memory, preserve unrelated content, and report exactly what changed with a source citation.\n\nForget request:\n${content}`,
      correct: `Akash explicitly confirmed this memory correction. Apply the workspace memory rules. Correct only the directly relevant memory, preserve unrelated content, avoid duplicates, and report exactly what changed with a source citation.\n\nCorrection:\n${content}`,
    };
    const turn = await dashboardTurnService.start({ message: prompts[action], kind: action === 'remember' ? 'remember' : 'forget', idempotencyKey: body?.idempotencyKey });
    sendJson(res, 202, turn);
    return;
  }

  if (url.pathname === '/api/openclaw/channels' && req.method === 'GET') {
    const store = await ensureStore();
    sendJson(res, 200, openClawChannelsFromStore(store));
    return;
  }

  if (url.pathname === '/api/openclaw/events' && req.method === 'GET') {
    const store = await ensureStore();
    sendJson(res, 200, (store.openClawEvents || []).slice(0, 50).map((event) => ({ ...event, ...suggestOpenClawTriage(event), triageStatus: event.triageStatus || 'suggested' })));
    return;
  }

  if (url.pathname === '/api/openclaw/events' && req.method === 'POST') {
    const store = await ensureStore();
    const body = await readBody(req);
    const event = {
      id: uid(),
      channel: body?.channel || 'telegram',
      direction: body?.direction || 'inbound',
      kind: body?.kind || 'message',
      sender: body?.sender || '',
      target: body?.target || body?.chatId || body?.chat_id || '',
      subject: body?.subject || '',
      body: body?.body || body?.text || '',
      from: body?.from || '',
      messageId: body?.messageId || body?.id || '',
      content: body?.content || body?.message || '',
      receivedAt: new Date().toISOString(),
      externalId: body?.externalId || '',
    };
    const processed = await recordInboundEvent(store, event, `Received OpenClaw event from ${event.channel}`, 'text');
    const nextStore = processed.store;
    await saveStore(nextStore);
    sendJson(res, 200, processed.event);
    return;
  }

  if (url.pathname === '/api/agentmail/inbound' && req.method === 'POST') {
    const store = await ensureStore();
    const body = await readBody(req);
    const event = {
      id: uid(),
      channel: 'email',
      direction: 'inbound',
      kind: 'message',
      sender: body?.from || body?.sender || '',
      target: body?.to || '',
      subject: body?.subject || '',
      body: body?.body || body?.text || '',
      from: body?.from || '',
      messageId: body?.messageId || body?.id || '',
      content: [body?.subject, body?.body || body?.text].filter(Boolean).join('\n\n'),
      receivedAt: body?.receivedAt || new Date().toISOString(),
      externalId: body?.messageId || body?.id || '',
    };
    const processed = await recordInboundEvent(store, event, 'Received AgentMail email', 'email');
    const nextStore = processed.store;
    await saveStore(nextStore);
    sendJson(res, 200, processed.event);
    return;
  }

  if (url.pathname.match(/^\/api\/openclaw\/events\/[^/]+\/accept$/) && req.method === 'POST') {
    const eventId = url.pathname.split('/')[4];
    const body = await readBody(req);
    const store = await ensureStore();
    const accepted = applyTriageAcceptance(store, eventId, body?.target);
    if (!accepted.event) {
      sendJson(res, 404, { error: 'Event not found' });
      return;
    }
    await saveStore(accepted.store);
    sendJson(res, 200, accepted.event);
    return;
  }

  if (url.pathname.match(/^\/api\/openclaw\/replies\/[^/]+\/approve$/) && req.method === 'POST') {
    const replyId = url.pathname.split('/')[4];
    const store = await ensureStore();
    const approved = approveReplyDraftOnServer(store, replyId);
    if (approved.error) {
      sendJson(res, 404, { error: approved.error });
      return;
    }
    await saveStore(approved.store);
    sendJson(res, 200, approved.reply);
    return;
  }

  if (url.pathname.match(/^\/api\/openclaw\/replies\/[^/]+$/) && req.method === 'PUT') {
    const replyId = url.pathname.split('/')[4];
    const store = await ensureStore();
    const body = await readBody(req);
    const now = new Date().toISOString();
    const existing = (store.openClawReplies || []).find((item) => item.id === replyId);
    if (!existing) {
      sendJson(res, 404, { error: 'Reply not found' });
      return;
    }
    const { reply: nextReply, approvalInvalidated: changedAfterApproval } = applyReplyPatch(existing, body, now);
    const nextStore = {
      ...store,
      openClawReplies: (store.openClawReplies || []).map((item) => item.id === replyId ? nextReply : item),
      auditLog: [{ id: uid(), timestamp: now, action: 'Updated OpenClaw reply draft', tier: 1, status: 'logged', reason: changedAfterApproval ? 'Content changed; prior approval was invalidated.' : 'Draft fields updated.' }, ...store.auditLog].slice(0, 100),
    };
    await saveStore(nextStore);
    sendJson(res, 200, nextReply);
    return;
  }

  if (url.pathname === '/api/openclaw/replies' && req.method === 'POST') {
    const store = await ensureStore();
    const body = await readBody(req);
    const event = (store.openClawEvents || []).find((item) => item.id === body?.eventId);
    const now = new Date().toISOString();
    const replyId = body?.id || uid();
    const reply = {
      id: replyId,
      eventId: body?.eventId || '',
      channel: body?.channel || event?.channel || 'telegram',
      target: body?.target || event?.target || event?.sender || event?.channel || '',
      originalContent: body?.originalContent || event?.content || '',
      draftContent: body?.draftContent || (event ? buildReplyDraft(event) : 'Thanks, noted.'),
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      note: body?.note || '',
    };
    const nextStore = {
      ...store,
      openClawReplies: [reply, ...(store.openClawReplies || []).filter((item) => item.id !== replyId)].slice(0, 50),
      auditLog: [{ id: uid(), timestamp: now, action: 'Created OpenClaw reply draft', tier: 1, status: 'logged', reason: reply.draftContent }, ...store.auditLog].slice(0, 100),
    };
    await saveStore(nextStore);
    sendJson(res, 200, reply);
    return;
  }

  if (url.pathname.match(/^\/api\/openclaw\/replies\/[^/]+\/send$/) && req.method === 'POST') {
    const replyId = url.pathname.split('/')[4];
    const store = await ensureStore();
    const sent = await sendApprovedReply(store, replyId);
    if (sent.error) {
      sendJson(res, 400, { error: sent.error });
      return;
    }
    await saveStore(sent.store);
    sendJson(res, 200, sent.reply);
    return;
  }

  if ((url.pathname === '/api/openclaw/command' || url.pathname === '/api/openclaw/sync') && req.method === 'POST') {
    sendJson(res, 410, { error: 'Placeholder OpenClaw endpoint removed; use /api/openclaw/turn or focused MCP tools', code: 'PLACEHOLDER_REMOVED' });
    return;
  }

  if (url.pathname === '/api/internal/mcp/overview' && req.method === 'GET') {
    sendJson(res, 200, await appService.getOverview());
    return;
  }

  if (url.pathname === '/api/internal/mcp/search' && req.method === 'GET') {
    sendJson(res, 200, await appService.search(url.searchParams.get('q') || '', Number(url.searchParams.get('limit') || 20)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/tasks' && req.method === 'GET') {
    sendJson(res, 200, await appService.listTasks(Object.fromEntries(url.searchParams)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/tasks' && req.method === 'POST') {
    sendJson(res, 201, await appService.createTask(await readBody(req)));
    return;
  }

  if (url.pathname.match(/^\/api\/internal\/mcp\/tasks\/[^/]+$/) && req.method === 'PATCH') {
    sendJson(res, 200, await appService.updateTask(decodeURIComponent(url.pathname.split('/')[5]), await readBody(req)));
    return;
  }

  if (url.pathname.match(/^\/api\/app\/tasks\/[^/]+$/) && req.method === 'DELETE') {
    sendJson(res, 200, await appService.deleteTask(decodeURIComponent(url.pathname.split('/')[4])));
    return;
  }

  if (url.pathname === '/api/internal/mcp/applications' && req.method === 'GET') {
    sendJson(res, 200, await appService.listApplications(Object.fromEntries(url.searchParams)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/applications' && req.method === 'POST') {
    sendJson(res, 201, await appService.createApplication(await readBody(req)));
    return;
  }

  if (url.pathname.match(/^\/api\/internal\/mcp\/applications\/[^/]+$/) && req.method === 'GET') {
    sendJson(res, 200, await appService.getApplication(decodeURIComponent(url.pathname.split('/')[5])));
    return;
  }

  if (url.pathname.match(/^\/api\/internal\/mcp\/applications\/[^/]+$/) && req.method === 'PATCH') {
    sendJson(res, 200, await appService.updateApplication(decodeURIComponent(url.pathname.split('/')[5]), await readBody(req)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/goals' && req.method === 'GET') {
    sendJson(res, 200, await appService.listGoals(Object.fromEntries(url.searchParams)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/captures' && req.method === 'GET') {
    sendJson(res, 200, await appService.listUnresolvedCaptures(Object.fromEntries(url.searchParams)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/captures' && req.method === 'POST') {
    sendJson(res, 201, await appService.createCapture(await readBody(req)));
    return;
  }

  if (url.pathname.match(/^\/api\/app\/captures\/[^/]+$/) && req.method === 'PATCH') {
    sendJson(res, 200, await appService.updateCapture(decodeURIComponent(url.pathname.split('/')[4]), await readBody(req)));
    return;
  }

  if (url.pathname.match(/^\/api\/app\/(people|documents|journal|habits|goals|subscriptions|watchlist)$/) && req.method === 'POST') {
    const resource = url.pathname.split('/')[3];
    const body = await readBody(req);
    const createByResource = {
      people: () => appService.createPerson(body),
      documents: () => appService.createDocument(body),
      journal: () => appService.createJournalEntry(body),
      habits: () => appService.createHabit(body),
      goals: () => appService.createGoal(body),
      subscriptions: () => appService.createSubscription(body),
      watchlist: () => appService.createWatchlistItem(body),
    };
    sendJson(res, 201, await createByResource[resource]());
    return;
  }

  if (url.pathname.match(/^\/api\/internal\/mcp\/captures\/[^/]+\/synthetic-fixture$/) && req.method === 'DELETE') {
    sendJson(res, 200, await appService.removeSyntheticCapture(decodeURIComponent(url.pathname.split('/')[5])));
    return;
  }

  if (url.pathname === '/api/internal/mcp/approvals' && req.method === 'GET') {
    sendJson(res, 200, await appService.getPendingApprovals(Object.fromEntries(url.searchParams)));
    return;
  }

  if (url.pathname === '/api/internal/mcp/activity' && req.method === 'POST') {
    sendJson(res, 201, await appService.recordActivity(await readBody(req)));
    return;
  }

  if (await serveStatic(req, res)) return;

  if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
    try {
      const html = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    } catch {
      // fall through
    }
  }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Not found', code: 'NOT_FOUND' }));
  } catch (error) {
    if (!res.headersSent) sendError(res, error);
    else res.end();
  }
});

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '127.0.0.1';

if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
  throw new Error('Dum-E refuses non-loopback binding. Keep HOST on 127.0.0.1.');
}

await dashboardTurnService.recoverInterrupted();

server.listen(port, host, () => {
  process.stdout.write(`API server listening on http://${host}:${port}\n`);
});
