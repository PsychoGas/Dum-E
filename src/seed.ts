import type { StoreShape } from './types';

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();
const dateOnly = (offset: number) => day(offset).slice(0, 10);

export const initialStore: StoreShape = {
  tasks: [
    { id: crypto.randomUUID(), title: 'Follow up with TCS recruiter', category: 'placements', status: 'todo', priority: 5, dueDate: dateOnly(2), notes: 'Ask for interview timeline' },
    { id: crypto.randomUUID(), title: 'Log leg day and creatine', category: 'gym', status: 'doing', priority: 2, dueDate: dateOnly(0) },
    { id: crypto.randomUUID(), title: 'Prepare resume version for campus drive', category: 'placements', status: 'todo', priority: 4, dueDate: dateOnly(4) },
  ],
  applications: [
    { id: crypto.randomUUID(), company: 'TCS', role: 'Developer', source: 'email-detected', status: 'Interview R1', deadline: dateOnly(3), dateApplied: dateOnly(-7), portalUrl: 'https://example.com/tcs', oaDate: dateOnly(1), interviewDate: dateOnly(5), notes: 'Recruiter: Priya', sourceEmails: ['offer@tcs.example'], updatedAt: day(-1), rounds: [{ roundNumber: 1, type: 'technical', scheduledAt: dateOnly(5), result: 'pending', source: 'email-detected' }], statusHistory: [{ status: 'Interview R1', timestamp: day(-1), source: 'email-detected', note: 'Recruiter confirmed first round.' }] },
    { id: crypto.randomUUID(), company: 'Infosys', role: 'System Engineer', source: 'manual', status: 'Applied', deadline: dateOnly(6), dateApplied: dateOnly(-3), portalUrl: 'https://example.com/infosys', updatedAt: day(-2), rounds: [], statusHistory: [{ status: 'Applied', timestamp: day(-3), source: 'manual' }] },
    { id: crypto.randomUUID(), company: 'Fidelity', role: 'Associate Engineer', source: 'referral', status: 'OA/Test Scheduled', deadline: dateOnly(8), dateApplied: dateOnly(-2), oaDate: dateOnly(2), notes: 'Referral: Aditya', updatedAt: day(-1), rounds: [{ roundNumber: 1, type: 'oa', scheduledAt: dateOnly(2), result: 'pending', source: 'referral' }], statusHistory: [{ status: 'OA/Test Scheduled', timestamp: day(-1), source: 'referral', note: 'OA scheduled through referral.' }] },
  ],
  memoryNodes: [
    { id: 'm1', kind: 'semantic', title: 'Placement focus', content: 'Akash is actively applying for campus placements and wants deadline-aware tracking.', eventAt: day(-30), ingestedAt: day(-29), tags: ['placements', 'priority'] },
    { id: 'm2', kind: 'procedural', title: 'Urgency preference', content: 'Treat placement deadlines and recruiter messages as high priority.', eventAt: day(-20), ingestedAt: day(-19), tags: ['preference'] },
    { id: 'm3', kind: 'episodic', title: 'TCS recruiter email', content: 'A recruiter confirmed the first interview round.', eventAt: day(-1), ingestedAt: day(-1), tags: ['email', 'interview'] },
    { id: 'm4', kind: 'semantic', title: 'Gym log habit', content: 'Akash wants simple workout logging without advice or prescriptions.', eventAt: day(-10), ingestedAt: day(-10), tags: ['gym'] },
  ],
  memoryEdges: [
    { id: 'e1', from: 'm3', to: 'm1', label: 'updates' },
    { id: 'e2', from: 'm2', to: 'm1', label: 'prioritizes' },
    { id: 'e3', from: 'm4', to: 'm2', label: 'shapes workflow' },
  ],
  captureItems: [
    { id: crypto.randomUUID(), content: 'Ask referral about timeline', capturedAt: day(0), source: 'voice', triage: 'unsorted' },
    { id: crypto.randomUUID(), content: 'Resume v3 for bulk applications', capturedAt: day(-1), source: 'text', triage: 'document' },
    { id: crypto.randomUUID(), content: 'Company portal changed status to interview scheduled', capturedAt: day(-2), source: 'email', triage: 'placement' },
  ],
  people: [
    { id: crypto.randomUUID(), name: 'Priya Sharma', tag: 'recruiter', linkedCompany: 'TCS', lastContacted: dateOnly(-1), notes: 'Clear email updates, prefers concise follow-ups.' },
    { id: crypto.randomUUID(), name: 'Aditya Mehra', tag: 'referral', linkedCompany: 'Fidelity', lastContacted: dateOnly(-4), notes: 'Can answer interview format questions.' },
  ],
  documents: [
    { id: crypto.randomUUID(), title: 'Resume v3', type: 'resume', version: 'v3', relatedApplicationId: 'none', uploadedAt: day(-3), extractedText: 'Tailored resume for placements and backend projects.' },
    { id: crypto.randomUUID(), title: 'Offer letter draft', type: 'offer-letter', uploadedAt: day(-6), extractedText: 'Draft offer letter stored for later review.' },
  ],
  journalEntries: [
    { id: crypto.randomUUID(), content: 'Felt productive today. Need to clean up placement follow-ups tomorrow.', createdAt: day(-1) },
    { id: crypto.randomUUID(), content: 'Gym session was shorter than planned, but consistency is holding.', createdAt: day(-2) },
  ],
  habits: [
    { id: crypto.randomUUID(), name: 'Read 20 minutes', cadence: 'daily', streak: 6, longestStreak: 11 },
    { id: crypto.randomUUID(), name: 'Workout', cadence: 'weekly', streak: 4, longestStreak: 8 },
  ],
  goals: [
    { id: crypto.randomUUID(), title: 'Land a placement offer', timeframe: 'semester', status: 'active', description: 'Move every active application forward each week.' },
    { id: crypto.randomUUID(), title: 'Keep gym streak alive', timeframe: 'quarter', status: 'active', description: 'Maintain a simple logging routine.' },
  ],
  subscriptions: [
    { id: crypto.randomUUID(), name: 'Notion', amount: 8, cycle: 'monthly', renewalDate: dateOnly(12), category: 'productivity' },
    { id: crypto.randomUUID(), name: 'Spotify', amount: 120, cycle: 'monthly', renewalDate: dateOnly(4), category: 'media' },
  ],
  watchlist: [
    { id: crypto.randomUUID(), title: 'System design interview prep', type: 'book', status: 'in-progress', tags: ['placements', 'interview'] },
    { id: crypto.randomUUID(), title: 'CDP automation notes', type: 'article', status: 'to-consume', link: 'https://example.com', tags: ['browser', 'automation'] },
  ],
  auditLog: [
    { id: crypto.randomUUID(), timestamp: day(-1), action: 'Parsed recruiter email into placement tracker', tier: 1, status: 'logged', reason: 'Email matched company and interview fields.' },
    { id: crypto.randomUUID(), timestamp: day(0), action: 'Created task from quick capture', tier: 1, status: 'logged', reason: 'User asked to remember a follow-up.' },
  ],
  openClawEvents: [],
  openClawReplies: [],
};
