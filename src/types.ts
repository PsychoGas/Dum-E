export type ViewKey =
  | 'overview'
  | 'capture'
  | 'tasks'
  | 'placements'
  | 'memory'
  | 'people'
  | 'documents'
  | 'journal'
  | 'habits'
  | 'goals'
  | 'subscriptions'
  | 'watchlist'
  | 'bridge'
  | 'audit';

export type MemoryKind = 'episodic' | 'semantic' | 'procedural';
export type TaskStatus = 'todo' | 'doing' | 'done';
export type TaskCategory = 'placements' | 'gym' | 'personal' | 'misc';
export type ApplicationStage =
  | 'Not Applied'
  | 'Applied'
  | 'OA/Test Scheduled'
  | 'OA Completed'
  | 'Interview R1'
  | 'Interview R2'
  | 'Interview R3+'
  | 'Offer Received'
  | 'Offer Accepted'
  | 'Offer Declined'
  | 'Rejected'
  | 'Withdrawn';

export type CaptureKind = 'unsorted' | 'task' | 'placement' | 'memory' | 'journal' | 'document';
export type ApprovalTier = 0 | 1 | 2;

export interface PlacementRound {
  roundNumber?: number;
  type: string;
  status?: string;
  scheduledAt?: string;
  result?: 'pending' | 'cleared' | 'rejected';
  notes?: string;
  source: 'email-detected' | 'manual' | 'referral';
}

export interface PlacementStatusChange {
  status: ApplicationStage;
  timestamp: string;
  source: 'email-detected' | 'manual' | 'referral';
  note?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  category: TaskCategory;
  status: TaskStatus;
  priority: number;
  dueDate?: string;
  linkedGoalId?: string;
  notes?: string;
}

export interface ApplicationItem {
  id: string;
  company: string;
  role: string;
  source: 'email-detected' | 'manual' | 'referral';
  status: ApplicationStage;
  deadline?: string;
  dateApplied?: string;
  portalUrl?: string;
  oaDate?: string;
  interviewDate?: string;
  notes?: string;
  sourceEmails?: string[];
  updatedAt: string;
  rounds?: PlacementRound[];
  statusHistory?: PlacementStatusChange[];
}

export interface MemoryNode {
  id: string;
  kind: MemoryKind;
  title: string;
  content: string;
  eventAt: string;
  ingestedAt: string;
  tags: string[];
}

export interface MemoryEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface CaptureItem {
  id: string;
  content: string;
  capturedAt: string;
  source: 'voice' | 'text' | 'email';
  triage: CaptureKind;
  resolvedTo?: string;
}

export interface Person {
  id: string;
  name: string;
  tag: string;
  photo?: string;
  lastContacted?: string;
  notes?: string;
  linkedCompany?: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  type: string;
  version?: string;
  relatedApplicationId?: string;
  uploadedAt: string;
  extractedText?: string;
}

export interface JournalEntry {
  id: string;
  content: string;
  createdAt: string;
}

export interface Habit {
  id: string;
  name: string;
  cadence: string;
  streak: number;
  longestStreak: number;
}

export interface Goal {
  id: string;
  title: string;
  timeframe: string;
  status: 'active' | 'paused' | 'completed' | 'abandoned';
  description: string;
}

export interface SubscriptionEntry {
  id: string;
  name: string;
  amount: number;
  cycle: 'monthly' | 'annual';
  renewalDate: string;
  category: string;
}

export interface WatchListItem {
  id: string;
  title: string;
  type: 'article' | 'video' | 'book' | 'paper';
  status: 'to-consume' | 'in-progress' | 'done';
  link?: string;
  tags: string[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  tier: ApprovalTier;
  status: 'logged' | 'pending approval' | 'approved' | 'blocked';
  reason: string;
}

export interface OpenClawEvent {
  id: string;
  channel: string;
  direction: 'inbound' | 'outbound';
  kind: 'message' | 'command' | 'status' | 'note';
  sender?: string;
  target?: string;
  subject?: string;
  body?: string;
  from?: string;
  messageId?: string;
  content: string;
  receivedAt: string;
  externalId?: string;
  suggestedKind?: 'task' | 'placement' | 'memory' | 'journal' | 'note';
  suggestedTitle?: string;
  suggestedReason?: string;
  triageStatus?: 'suggested' | 'accepted' | 'ignored';
  triagedAt?: string;
}

export interface OpenClawReply {
  id: string;
  eventId: string;
  channel: string;
  target: string;
  originalContent: string;
  draftContent: string;
  status: 'draft' | 'approved' | 'sent';
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  sentAt?: string;
  note?: string;
}

export interface StoreShape {
  tasks: TaskItem[];
  applications: ApplicationItem[];
  memoryNodes: MemoryNode[];
  memoryEdges: MemoryEdge[];
  captureItems: CaptureItem[];
  people: Person[];
  documents: DocumentItem[];
  journalEntries: JournalEntry[];
  habits: Habit[];
  goals: Goal[];
  subscriptions: SubscriptionEntry[];
  watchlist: WatchListItem[];
  auditLog: AuditLogEntry[];
  openClawEvents: OpenClawEvent[];
  openClawReplies: OpenClawReply[];
}

export type ConnectorState = 'connected' | 'stub' | 'offline';

export interface IntegrationStatus {
  key: string;
  label: string;
  state: ConnectorState;
  detail: string;
}

export interface OpenClawStatusPayload {
  configured: boolean;
  reachable: boolean;
  state?: 'online' | 'offline' | 'degraded';
  detail: string;
  lastCheckedAt?: string;
  checkedAt?: string;
  version?: string;
  gatewayUrl?: string;
  gatewayMode?: string;
  dashboardSessionKey?: string;
  sessionCount?: number;
  lastActivityAt?: string;
  agent?: {
    id: string;
    name: string;
    workspace?: string;
    model?: string;
    provider?: string;
  };
  error?: { code: string; message: string; retryable?: boolean };
  warning?: string;
}

export interface OpenClawChannelStatus {
  key: string;
  label: string;
  state: ConnectorState;
  detail: string;
  lastMessageAt?: string;
}

export interface DashboardTurn {
  id: string;
  state: 'queued' | 'running' | 'completed' | 'failed';
  sessionKey: string;
  message: string;
  response?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  model?: string;
  provider?: string;
  durationMs?: number;
  usage?: { input?: number; output?: number; cacheRead?: number; total?: number };
  error?: { code: string; message: string };
  kind?: 'chat' | 'remember' | 'forget';
}

export interface OpenClawActivity {
  id: string;
  type: string;
  title: string;
  status: string;
  occurredAt?: string;
  sessionKey: string;
  model?: string;
}

export interface MemoryIndexStatus {
  state: 'ready' | 'degraded' | 'offline';
  backend?: string;
  files: number;
  chunks: number;
  dirty: boolean;
  provider?: string;
  model?: string;
  vectorEnabled?: boolean;
  fullTextEnabled?: boolean;
  checkedAt: string;
  error?: { code: string; message: string };
}

export interface MemoryProjectionEntry {
  id: string;
  sourceType: 'long-term' | 'daily';
  sourcePath: string;
  sourceLine: number;
  date?: string;
  section: string;
  content: string;
  tags: string[];
  contentHash: string;
  lastModifiedAt: string;
}

export interface MemoryProjection {
  generatedAt: string;
  fileCount: number;
  entryCount: number;
  files: Array<{ path: string; sourceType: 'long-term' | 'daily'; date?: string; size: number; lastModifiedAt: string }>;
  entries: MemoryProjectionEntry[];
}

export interface MemorySearchResult {
  id: string;
  sourcePath: string;
  sourceLine?: number;
  endLine?: number;
  score?: number;
  snippet: string;
}
