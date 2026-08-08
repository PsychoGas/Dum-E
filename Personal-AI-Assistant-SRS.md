# Personal AI Assistant System — Software Requirements Specification (SRS)

**Project codename:** (to be decided — internally referred to as "the Assistant" or "Jarvis" throughout this document)
**Owner:** Akash
**Document purpose:** This is the canonical, long-term reference for what this system is, what it must do, and how it should be built. It is intended to be handed to any AI coding assistant, contractor, or collaborator as complete context, without requiring prior conversation history. Treat this as the single source of truth. When in doubt during implementation, this document wins over ad-hoc decisions.

**Document status:** Living document. Update it as scope evolves — do not let implementation drift silently away from this spec. If a feature described here turns out to be wrong or unnecessary, update the doc, don't just skip it silently.

---

## 1. Vision

A single, always-on, personal AI assistant that lives across every device and channel Akash uses — voice, chat, desktop, browser — and that actually *remembers* him: his projects, his preferences, his ongoing tasks, his college placement process, his health routine. It should feel less like "a chatbot with plugins" and more like a competent, discreet chief-of-staff who never forgets anything, proactively flags what matters, and can act on the world (browse, email, schedule, code) on his behalf within limits he controls.

Guiding principles for every design decision in this project:

1. **Reliability over novelty.** A feature that works 95% of the time and fails silently is worse than a feature that doesn't exist. Prefer boring, provable infrastructure (real databases, established protocols) over clever hacks.
2. **Memory is the core asset.** The knowledge graph is the most valuable, hardest-to-rebuild part of this system. Every architectural decision should protect memory integrity and portability.
3. **Human stays in control.** Autonomy is opt-in and tiered. Nothing that sends money, sends messages externally, or deletes data runs without an approval model appropriate to its risk.
4. **Free / self-hosted first.** Prefer open-source and self-hostable components. Paid APIs (LLM inference, TTS, etc.) are acceptable where unavoidable, but the system should never be architecturally locked into a single paid vendor.
5. **Build once, extend forever.** This is a lifelong system, not a hackathon project. Favor extensible, well-documented architecture over the fastest thing to ship today.

---

## 2. Scope

### 2.1 In scope
- A single-user, self-hosted personal assistant built around **OpenClaw** as the core agent/gateway/channel layer.
- Persistent, structured, queryable long-term memory (episodic / semantic / procedural) with a visual knowledge graph.
- Multi-channel access: voice (low-latency, always-on), chat (Telegram/WhatsApp/Discord/etc., whatever OpenClaw already supports), and a custom web dashboard.
- Task management with smart categorization/prioritization.
- Email ingestion and processing (via AgentMail or equivalent forwarding setup).
- A dedicated **college placement / job application tracker**, fed both by email parsing and manual entry.
- A simple **gym & supplement log**.
- Browser automation and basic desktop control.
- Coding assistant capability (leveraging OpenClaw's existing exec/coding tools).
- Calendar and third-party connector integration (Google Calendar, Todoist, etc.).
- Proactive behavior (reminders, digests, anomaly flags) — not purely reactive chat.
- A reliability/trust layer: audit logging, approval tiers, graceful degradation, cost visibility.
- A unified, clean dashboard UI tying all of the above together.

### 2.2 Explicitly out of scope (for now)
- Work-specific modes (Hitwicket-specific dashboards/workflows).
- Study/exam-prep mode, spaced repetition, course-specific tooling.
- Robotics-project-specific memory namespace.
- Multi-user support (this is single-user by design — no auth/tenancy complexity needed).
- Smart home / IoT control (not requested; revisit later if desired).

If any "out of scope" item becomes desired later, it should be added as a new section rather than bolted on ad hoc — keep this document updated.

---

## 3. High-Level Architecture

```
                         ┌───────────────────────────┐
                         │   Dashboard (Web UI)       │
                         │   - Graph view              │
                         │   - Task/Kanban view         │
                         │   - Placement tracker view    │
                         │   - Gym log view               │
                         │   - Audit log / trust panel      │
                         └──────────────┬────────────────┘
                                        │ reads/writes via API
        ┌───────────────────────────────┼───────────────────────────────┐
        │                               │                               │
┌───────▼────────┐            ┌─────────▼─────────┐          ┌──────────▼─────────┐
│   OpenClaw       │            │  Memory Layer       │          │  Task/Tracker Layer  │
│   Gateway         │◄──────────►  Graphiti + Neo4j     │          │  Todoist (MCP) +      │
│  (core agent,      │            │  (episodic/semantic/  │          │  Placement Tracker DB   │
│   channels, voice,   │            │   procedural graph)     │          │  (custom, see §6)         │
│   browser, exec,       │            └─────────────────────┘          └───────────────────────┘
│   cron, skills)          │
└──────────┬───────────────┘
           │
   ┌───────┴────────┬─────────────────┬─────────────────┬───────────────────┐
   │                │                 │                 │                    │
┌──▼───┐      ┌─────▼─────┐    ┌──────▼──────┐   ┌───────▼───────┐   ┌────────▼────────┐
│Voice  │      │  Email      │    │  Browser      │   │  Calendar/      │   │  Chat Channels     │
│(Real- │      │ (AgentMail   │    │  (CDP-based    │   │  Connectors      │   │ (Telegram/WhatsApp/ │
│time,   │      │  forwarding)  │    │  automation)    │   │ (Google Cal,      │   │  Discord/etc, all    │
│WebRTC)  │      └─────────────┘    └───────────────┘   │  Todoist)          │   │  native to OpenClaw)  │
└────────┘                                              └───────────────────┘   └─────────────────────┘
```

**Why OpenClaw as the core:** it already ships with multi-channel messaging (WhatsApp, Telegram, Slack, Discord, Signal, iMessage, and more), realtime low-latency voice (WebRTC via OpenAI Realtime / Google Live — not a slow chained STT→LLM→TTS pipeline), browser automation (CDP-based, Playwright underneath), cron/scheduling, an extensible skills/plugin ecosystem, and a memory tool interface that can be pointed at an external store. Building the custom parts (memory graph, placement tracker, dashboard) *around* OpenClaw rather than replacing any of this is the efficient path.

---

## 4. Functional Requirements

Each feature below should be read as: **what it must do**, **why it matters**, and **acceptance criteria** where useful. Priority tags: **[P0]** = core, unusable without it. **[P1]** = important, should ship in v1. **[P2]** = valuable, can come after v1 stabilizes.

### 4.1 Voice Interaction — [P0]

- Always-on / wake-word voice mode on primary devices (desktop and phone).
- Low-latency, natural-feeling conversation — realtime audio streaming, not a batch STT→LLM→TTS round trip. Target: feels like a phone call, not a walkie-talkie.
- Barge-in support (ability to interrupt the assistant mid-sentence).
- Voice sessions must share full context/memory with text sessions — switching from voice to chat mid-task should feel seamless, no repeated context.
- Voice input should be able to create tasks, log gym sessions, query the placement tracker, and trigger browser/agent actions — not just Q&A.

**Acceptance criteria:** A spoken instruction like "add a task to follow up with the TCS recruiter by Friday" results in a correctly parsed, correctly due-dated task without further clarification needed for well-formed requests.

### 4.2 Memory System — [P0]

This is the architectural core of the system. Requirements:

- **Three memory types, explicitly modeled:**
  - *Episodic* — raw events/conversations/logs, timestamped, treated as ground truth (what actually happened/was said).
  - *Semantic* — extracted facts and entities distilled from episodes (what is now known to be true, e.g. "Akash is applying to Company X for Role Y").
  - *Procedural* — learned preferences and behavioral patterns (how Akash likes things done — e.g., preferred task phrasing, which senders are noise vs. urgent, communication tone).
- **Temporal awareness:** the graph must track *when something happened* and *when it was learned*, and must support point-in-time queries ("what did I know about this on X date") and non-destructive updates (facts get invalidated/superseded, not silently overwritten).
- **Graph-based storage**, not flat files as the source of truth. (Recommended: Graphiti on Neo4j — purpose-built for exactly this episodic/semantic/temporal structure. See §6.)
- **Visual graph UI**, Obsidian-graph-style: nodes and edges, explorable, showing real relationships (person↔project, task↔deadline, company↔application, etc.), not a black box.
- **Conversation/fact separation:** raw chat logs must not pollute the clean semantic layer. Every raw episode should get distilled into structured semantic nodes; the dashboard graph view should default to showing the semantic layer, with episodic detail available on drill-down.
- **Memory decay/archiving, not deletion:** old/stale information should fade from active default recall (deprioritized in retrieval ranking) but remain queryable/auditable, not hard-deleted, unless explicitly requested.
- **Explicit privacy controls:** ability to say "forget this" / exclude a topic from memory, and have that instruction actually enforced going forward, not just for the current session.
- **Optional human-readable mirror:** an Obsidian vault (or similar markdown layer) can exist as a human-browsable daily-log surface, syncing into the structured graph — nice-to-have, not the source of truth.

**Acceptance criteria:** Asking "what do you know about my internship applications from two months ago vs now" should return a coherent, temporally accurate answer reflecting how the situation evolved, not just the latest snapshot.

### 4.3 Task Management — [P0]

- Natural-language task capture from any channel (voice, chat, email-derived).
- Automatic categorization (e.g., personal / placements / gym / misc) and prioritization (based on deadlines, explicit urgency cues, and learned patterns of what Akash treats as urgent).
- Full CRUD: add, edit, complete, delete, reschedule — via natural language, not just UI clicks.
- Clean list/board view in the dashboard (list and Kanban-style views both useful — task boards benefit from both).
- Recurring tasks support (e.g., weekly gym check-in, recurring supplement restock reminder).
- Should NOT reinvent task storage from scratch — integrate with **Todoist via MCP** as the underlying store/UI-of-record where sensible, with the assistant acting as the smart natural-language layer on top. (See §6 for rationale.)

**Acceptance criteria:** "What's on my plate this week" returns an accurately prioritized, correctly categorized list pulled live from the task store, not from stale memory.

### 4.4 Email Integration — [P0]

- Emails forwarded to (or received at) an AgentMail-provisioned address are ingested automatically.
- Assistant should: summarize incoming mail, extract actionable items (tasks, deadlines, exam/interview dates), and file relevant facts into memory.
- Placement-related emails (see §4.6) get special-cased parsing: company name, role, application status change, deadline, exam/interview date/time, portal link.
- Proactive alerting for anything flagged urgent (e.g., "OA scheduled in 18 hours and you haven't confirmed").
- Should be able to draft replies for review (approval-gated — see §4.10) rather than auto-sending by default.

**Acceptance criteria:** Forwarding a placement confirmation email results in a correctly populated/updated entry in the Placement Tracker without manual data entry.

### 4.5 Task/Placement Tracker Data Model note
See §4.6 for the full placement tracker spec — it is significant enough to warrant its own section.

### 4.6 College Placement / Job Application Tracker — [P0]

This is a first-class module, not a generic task list. Placements are a critical, high-stakes, time-bound period of Akash's life and deserve dedicated structure.

**Core entity: "Application"**, with fields:
- Company name
- Role/position
- Source (email-detected / manually added / referral)
- Application status (enum — see below)
- Application deadline (if not yet applied)
- Date applied
- Portal/application link
- Assessment/OA (online assessment) date & time, if scheduled
- Interview round(s): round number, type (technical/HR/managerial), scheduled date/time, outcome
- Result per round (pending / cleared / rejected)
- Overall current stage
- Notes (freeform — e.g., referral contact, prep notes, recruiter contact info)
- Source email(s) linked, for traceability back to the original communication
- Last updated timestamp

**Status enum (application lifecycle):**
`Not Applied` → `Applied` → `OA/Test Scheduled` → `OA Completed` → `Interview R1` → `Interview R2` → `Interview R3+` → `Offer Received` → `Offer Accepted` / `Offer Declined` → `Rejected` (can occur at any stage) → `Withdrawn`

**Required behaviors:**
- **Auto-ingestion:** Parse incoming placement-related emails to auto-create or auto-update application entries (new application confirmation, status change, OA/interview scheduling, results).
- **Manual entry:** Akash should be able to say/type "I just applied to Company X for Role Y" or paste a job link and have it create a properly structured entry, including fetching role/company details from the link via browser automation where feasible.
- **Deadline awareness:** Any application still in `Not Applied` with an approaching deadline should trigger proactive reminders (configurable lead time, e.g., 48h and 6h before deadline).
- **Exam/interview calendar sync:** OA dates and interview slots should automatically create/update corresponding calendar events (Google Calendar), not live only in the tracker.
- **Dashboard view:** A dedicated tracker view showing:
  - "To Apply" — open opportunities not yet applied to, sorted by deadline urgency
  - "Applied / In Progress" — grouped or sortable by current stage
  - "Upcoming" — anything with a scheduled OA/interview in the next N days, prominently surfaced
  - "Closed" — offers, rejections, withdrawals (for reference/history)
- **Conflict detection:** flag overlapping OA/interview times across different companies.
- **Prep nudges (optional, P2):** if an interview is scheduled, proactively ask if Akash wants a prep reminder / relevant notes surfaced from memory.

**Acceptance criteria:** At any point, Akash should be able to ask "what do I need to apply to before Friday" or "what's my interview schedule next week" and get a fully accurate answer sourced from the tracker, not from memory guesswork.

### 4.7 Gym & Supplement Log — [P1]

- Simple structured logging: workout sessions (date, body part/split, optional notes), supplement intake (creatine, whey, timing), and basic body metrics if Akash chooses to log them (weight, etc.) — purely as a personal log, not as medical/nutritional advice generation.
- Voice-loggable ("log today's leg day" / "took my creatine").
- Dashboard view: simple calendar/streak view + recent log list.
- The assistant should **not** generate dosage, diet, or medical guidance — this module is for logging/tracking convenience only, reflecting what Akash has already decided with other sources, not for the assistant to prescribe.

**Acceptance criteria:** "Show me my gym consistency this month" returns an accurate log-derived summary.

### 4.8 Browser Automation & Desktop Control — [P1]

- Full browser automation via OpenClaw's existing CDP-based browser tool: navigate, click, fill forms, extract data, screenshot.
- Should be usable for: filling out job applications (with review before final submit unless explicitly pre-approved), researching companies, pulling structured data off pages into memory/tracker.
- Desktop control via OpenClaw's node system for basic device actions (app open/close, volume, etc. — whatever is already supported); this is a lower-priority convenience layer, not core.
- Isolated browser profile for automation, separate from personal browsing (security best practice — already an OpenClaw default pattern).

### 4.9 Coding Assistant — [P1]

- Leverage OpenClaw's existing exec/coding skill set for ad hoc coding help, script generation, and automation tasks Akash wants done on his own machine.
- Should have appropriate execution sandboxing/approval for anything that writes/deletes files or runs arbitrary shell commands (see §4.10).

### 4.10 Automation & Agency — [P0]

- **Tiered approval model** for autonomous actions:
  - *Tier 0 — Auto-run, no approval:* read-only actions (searching, summarizing, checking status).
  - *Tier 1 — Auto-run, logged, reversible:* creating/editing tasks, drafting (not sending) emails, updating tracker entries.
  - *Tier 2 — Requires explicit approval:* sending emails/messages externally, submitting job applications, deleting data, any spend of money, any irreversible external action.
- **Scheduled/recurring workflows** (cron-based, via OpenClaw's existing scheduler): e.g., Sunday-night weekly review and next-week priority proposal, daily morning briefing.
- **Multi-step task decomposition:** a request like "plan my week" should break down into calendar-aware, tracker-aware, task-aware sub-actions, not produce a single flat reminder.
- **Daily/on-demand briefing:** calendar for the day, urgent emails, top task priorities, any placement deadlines/interviews coming up, optionally gym reminder — deliverable via voice or text, on a schedule or on request.

### 4.11 Proactive Intelligence — [P0]

- Context-aware nudges based on inactivity/deadlines (e.g., a task untouched for N days near its deadline).
- Anomaly flags — noticing when something expected didn't happen (a recurring habit skipped, a task silently gone overdue, a placement deadline approaching with no application started).
- All proactive messaging should be tunable in frequency/aggressiveness — this must not become spammy; Akash should be able to say "less of this" and have it stick (procedural memory).

### 4.12 Multi-Modal Input — [P1]

- Image/screenshot understanding (e.g., pasting a screenshot of an error, a job posting, a document).
- Voice memos auto-transcribed and convertible into tasks/notes/memory entries.
- Document ingestion (PDFs — e.g., offer letters, application forms) into memory/tracker where relevant.

### 4.13 Reliability & Trust Layer — [P0]

- **Audit log:** a running, reviewable record of every autonomous action taken (what, when, why, which tier of approval it required/received). Must be visible in the dashboard.
- **Graceful degradation:** if the memory graph, a connector, or an external API is down, the assistant should say so and fall back to reduced functionality — never fail silently or hallucinate data it can't actually retrieve.
- **Cost/usage visibility:** a dashboard panel tracking API usage/cost (LLM calls, voice minutes, etc.) since always-on voice + browser agents can burn through paid API budgets quickly.
- **Explain-yourself command:** for any autonomous action, Akash should be able to ask "why did you do that" and get the actual reasoning, sourced from the audit log, not a fabricated post-hoc justification.

### 4.14 Personality & Cross-Device Experience — [P2]

- Configurable tone/personality (formality, humor level) — cosmetic but meaningfully affects daily-use satisfaction.
- Seamless handoff across channels: start a conversation on voice, continue on desktop chat, with full context carried over (OpenClaw supports this natively across its channels/sessions).

### 4.15 Dashboard (Unified UI) — [P0]

A single web dashboard is the visual home base for everything above. Required views:
- **Overview/home:** today's briefing — calendar, top tasks, placement alerts, any urgent flags.
- **Memory graph view:** explorable node graph (Obsidian-style) of the semantic memory layer.
- **Task view:** list + Kanban board, filterable/sortable.
- **Placement tracker view:** as specified in §4.6 — to-apply / in-progress / upcoming / closed.
- **Gym log view:** calendar/streak + recent entries.
- **Audit/trust panel:** action log, approval queue for Tier 2 actions, cost/usage stats.
- **Quick capture inbox view:** unsorted items awaiting triage (see §4.16).
- **Document vault view:** browsable/searchable file store (see §4.17).
- **Subscription tracker view:** recurring expenses (see §4.18).
- **Retrospectives view:** archive of generated weekly/monthly summaries (see §4.19).
- **Habit tracker view:** streaks and check-ins (see §4.21).
- **Goal tracker view:** active goals and linked tasks (see §4.22).
- **Watch/reading list view:** consumption backlog (see §4.23).
- **Relationships view:** contact cards with photos, last-contacted status, linked history (see §4.34).
- **Journal view:** daily reflection entries, browsable historically (see §4.35).
- **Global search bar:** present on every view (see §4.20).

**Design requirement:** clean, modern, low-clutter — this is a daily-use tool, not a demo. Prioritize glanceability over feature density on the home view; deeper detail lives one click in.

### 4.16 Quick Capture Inbox — [P0]

A frictionless, always-available "dump this now" channel — the second-brain equivalent of a physical inbox tray. The core promise: capturing a thought should never require deciding where it goes.

- Capture via any channel (voice, chat, dashboard widget) with zero required structure — just raw text/voice in.
- Every captured item lands in an **Unsorted** queue, timestamped, with the raw content preserved verbatim (this becomes an episodic memory entry regardless of what happens next).
- **Scheduled or on-demand triage:** the assistant reviews the unsorted queue (as part of the daily briefing or on request) and proposes where each item belongs — new task, placement tracker entry, document vault item, memory fact, or "just a note" — with one-tap/one-word confirmation rather than requiring Akash to re-type or re-explain.
- Items should never silently disappear — if something sits untriaged past a configurable threshold, it should surface as a gentle nudge, not vanish into the void.
- **Acceptance criteria:** Akash can say "quick note: ask referral about timeline" mid-conversation about something unrelated, and it's captured without derailing the current task, then correctly triaged later without him having to remember to follow up.

### 4.17 Document Vault (incl. Resume/Portfolio Version Tracking) — [P1]

Structured, searchable storage for documents that matter — not a dumb file drop.

- Stores and indexes: offer letters, ID documents, resume versions, transcripts, certificates, and any other file Akash wants centrally tracked.
- Every document is linkable from other entities — e.g., a resume version attached to a specific Placement Tracker application entry, an offer letter attached to its corresponding application's "Offer Received" status.
- **Resume/portfolio version tracking (specific requirement):** since tailored resumes are typically sent per application, the vault must track which resume version was sent to which company/application, with a simple version history (v1, v2, v3...) so Akash can always answer "what did I actually send them" without guessing.
- Full-text search across document contents (not just filenames) — feeds into the unified search (§4.20).
- Documents should be extractable into memory/tracker facts where relevant (e.g., an uploaded offer letter should auto-update the corresponding application's status and key terms).

**Acceptance criteria:** "Which resume did I send to Company X" returns the correct version instantly, with a link to the file.

### 4.18 Subscription / Recurring Expense Tracker — [P2]

Lightweight tracking of recurring payments — not a full budgeting/finance app, just enough to avoid surprise renewals and lost track of spend.

- Entity: subscription (name, amount, billing cycle, renewal date, category, payment method label — no actual payment credentials ever stored).
- Reminders ahead of renewal dates, especially for anything with a free-trial-to-paid conversion.
- Simple dashboard view: active subscriptions, total recurring monthly/annual spend, upcoming renewals.
- Can be populated via email parsing (subscription confirmation/renewal emails) similarly to the placement tracker's email ingestion pattern, or manual entry.

### 4.19 Weekly / Monthly Retrospectives — [P1]

Periodic, auto-generated reflective summaries — designed for looking back, not for action items (those live in tasks/nudges elsewhere).

- **Weekly retrospective** (auto-generated, e.g., Sunday night): tasks completed vs. planned, placement applications progressed, gym/supplement consistency, notable new memory graph entries, any subscriptions renewed.
- **Monthly retrospective:** a rolled-up view of the above across the month, plus longer-arc trends (e.g., "your gym consistency dropped in weeks 3–4," "placement activity picked up mid-month").
- Retrospectives are stored and browsable historically in the dashboard (§4.15) — this becomes a genuine longitudinal record of Akash's life over time, which is a core "second brain" value, not just a feature.
- Should be low-noise and factual — this is a mirror, not another nagging notification.

### 4.20 Unified Search — [P0]

A single global search surface across the entire system — the connective tissue that makes this feel like one second brain instead of five separate modules.

- One search bar (dashboard header, plus voice/chat equivalent — "find everything about X") that queries across: memory graph (episodic + semantic), tasks, placement tracker, document vault (full-text), gym/supplement logs, subscriptions, and retrospectives.
- Results should be ranked by relevance and clearly labeled by source type (task vs. memory vs. document, etc.), with direct links into the relevant module/view.
- This must be a true cross-module query layer, not five separate search boxes bolted together — architecturally, this likely means either a unifying index/search service that all modules write into, or a fan-out query pattern the dashboard executes across each backend. Decide and document this explicitly during implementation (see §9).

**Acceptance criteria:** Searching "Company X" surfaces the placement tracker entry, any related emails/facts in memory, any linked documents (resume version sent), and any related tasks — in one result set.

### 4.21 Habit Tracker — [P1]

Broader than the gym log (§4.7) — tracks any recurring personal habit Akash wants to build or maintain.

- Define arbitrary habits with a target cadence (daily/weekly/custom), e.g., reading, meditation, sleep schedule, screen-time limits.
- Voice/chat-loggable check-ins ("mark today's reading done").
- Visual streak view in the dashboard — current streak, longest streak, completion rate over time.
- Missed-habit awareness feeds into proactive nudges (§4.11) and weekly retrospectives (§4.19), but should stay encouraging, not guilt-inducing — tone matters here.
- Should share infrastructure with the gym/supplement log rather than being a fully separate subsystem (both are "recurring personal tracking" at heart).

### 4.22 Goal Tracker — [P1]

Longer-horizon goals that give the rest of the system something to prioritize against — this is what elevates task management from a to-do list to actual planning.

- Define goals with a timeframe (e.g., quarter/semester/year), a status (active / paused / completed / abandoned), and a freeform description of what "done" looks like.
- **Tasks can be explicitly linked to a goal**, so progress on a goal is derived from real linked task completion, not just self-reported.
- Goal view shows: progress (based on linked task completion), linked tasks, time remaining.
- The assistant should factor active goals into prioritization logic — e.g., "plan my week" should weight tasks that serve an active goal higher than unlinked busywork, and should be able to say "you have three active goals but nothing this week moves any of them forward" as a proactive flag.
- Goals should surface in weekly/monthly retrospectives as a check-in point, not just a static list.

### 4.23 Watch / Reading List — [P2]

A capture-and-consume backlog for articles, videos, books, and papers Akash wants to get to — with what he actually learns from them feeding back into the second brain.

- Quick-add via link (browser automation can fetch title/summary metadata automatically) or manual entry.
- Simple backlog view: to-consume / in-progress / done, optionally tagged by topic.
- **Highlights/notes capture:** when Akash finishes something and wants to save key takeaways, those notes should be captured as structured semantic memory entries (not just sit in the reading list itself), so a book he read six months ago can still surface when relevant to a later conversation.
- Should integrate with the quick capture inbox (§4.16) as one of its possible triage destinations — "add this link to my reading list" is a natural quick-capture outcome.

### 4.24 Intelligence Layer — Overview

Everything in §4.1–4.23 makes this system organized. This section is what makes it feel genuinely intelligent — proactive, synthesizing, and occasionally surprising in a good way. This layer is largely built on top of existing infrastructure (memory graph, browser automation, voice, scheduling) rather than requiring new subsystems — it's the difference between having the pieces and actually using them well. Treat this section as equally core to the project's identity as the tracking modules, not as a "nice to have" afterthought.

### 4.25 Autonomous Pre-Event Briefings — [P1]

- Before any calendar event flagged as important (interviews, OAs, key meetings), the assistant automatically researches relevant context — company news, Glassdoor/review sentiment, interviewer background if a name/LinkedIn is available — without being asked.
- Delivered as a briefing (voice or text) ahead of the event, timed sensibly (e.g., the morning of, or the evening before for early-morning events).
- Pulls from memory (past notes on the company/application) plus live browser research, and should cite what it found vs. what it already knew.
- **Acceptance criteria:** The morning of an interview, Akash receives a briefing he didn't have to request, containing genuinely useful, current information.

### 4.26 Decision Support / Structured Comparisons — [P1]

- On request (e.g., "should I take Offer A or Offer B"), the assistant pulls every known relevant fact from memory — salary, location, culture notes, anything Akash has mentioned in passing — into a structured, side-by-side comparison.
- Must be grounded in Akash's actual data, not generic advice — if a fact isn't known, it should say so rather than fill the gap with assumption.
- Should present tradeoffs neutrally; final decisions remain Akash's — this is a reasoning aid, not a recommendation engine that decides for him.

### 4.27 Silent Application Portal Monitoring — [P1]

- Many companies update application status on a web portal without sending an email. The assistant should periodically check known application portal URLs (via browser automation) for status changes on entries in the Placement Tracker (§4.6).
- Detected changes update the tracker automatically and trigger a proactive alert.
- Frequency should be configurable to avoid excessive load/rate-limiting on target sites; respect login/session requirements safely (see security notes in §4.8/§9).

### 4.28 Mock Interview / Rehearsal Mode — [P2]

- On request, the assistant role-plays as an interviewer for a specific company/role using the realtime voice pipeline, informed by whatever pre-event research (§4.25) or memory exists for that application.
- Should be able to give feedback afterward (clarity, completeness, areas to improve) rather than just asking questions.

### 4.29 Autonomous Pattern Insights — [P1]

- The assistant should periodically (e.g., as part of retrospectives, §4.19) surface non-obvious patterns it notices across the memory graph and tracking modules — without being explicitly asked — such as correlations between habits, task completion, gym consistency, and placement activity.
- These insights must be genuinely data-grounded (traceable to real logged data) — never fabricated or overconfident pattern-matching on too little data.
- Should be low-frequency and high-signal — a handful of genuinely interesting observations, not a constant stream of trivial correlations.

### 4.30 Tailored Application Material Drafting — [P2]

- On request, draft cover letters or application blurbs pulling specific, real details from the memory graph (actual projects, actual experience, actual phrasing Akash has used before) rather than generic filler.
- Always routed through the Tier 2 approval gate (§4.10) before anything is sent — drafts only, never auto-submitted.

### 4.31 Tone / Sentiment Check on Outgoing Drafts — [P2]

- Before any drafted email/message enters the Tier 2 approval queue, the assistant should do a quick pass checking that it reads as intended (confident, professional, appropriately warm, etc.) and flag anything that reads off.
- This is a lightweight quality pass, not a rewrite forced on Akash — suggestions only, final wording stays his call.

### 4.32 "Catch Me Up" Synthesis Command — [P0]

- A single command/phrase ("catch me up") that synthesizes across every module into one coherent, prioritized answer — today's calendar, urgent tasks, placement alerts, anything flagged from pattern insights, quick-capture items awaiting triage — rather than requiring Akash to check five views separately.
- This is distinct from unified search (§4.20): search retrieves on a specific query; "catch me up" proactively synthesizes a full-picture status update on demand.

### 4.33 Energy-Aware Scheduling — [P2]

- Over time, the assistant should learn patterns in when Akash actually completes demanding tasks vs. when tasks tend to slip, and use that to suggest better time slots for new tasks — not just picking the next empty calendar gap.
- This is a procedural-memory-driven feature (§4.2) — it should improve with more data, and should be transparent about its confidence (e.g., "based on the last month, you tend to knock out coding tasks best in the evening").

### 4.34 Relationships / Contacts Layer — [P1]

A dedicated people-focused layer in the memory graph — recruiters, referrals, mentors, friends, family — distinct from the company/project entities elsewhere in the system. This is what gives the assistant continuity about *who* matters to Akash, not just *what* he's working on.

- **Person entity** with: name, photo, relationship type/tag (recruiter, mentor, friend, family, professional contact, etc.), how they're connected (e.g., linked to a specific company/application), last-contacted date, freeform notes, and a linked history of relevant interactions/facts pulled from memory and email.
- **Photo upload:** a proper front-end contact card UI — Akash can upload/attach a photo per person, not just a name in a list. Cards should render with the photo prominently, similar to a clean native contacts app rather than a spreadsheet row.
- **Gentle reach-out nudges:** if someone tagged as worth maintaining contact with hasn't been interacted with in a configurable window, the assistant can proactively surface a "you haven't spoken to X in a while" nudge — tuned to be a light touch, not guilt-driven, and easily dismissible/snoozable.
- **Auto-linking:** where possible, incoming emails and placement-tracker activity should auto-populate/update relevant Person entities (e.g., a recruiter's name and email surfaced from a placement email becomes a linked contact automatically), with manual entry always available as a fallback.
- **Dashboard view:** a dedicated Relationships view — browsable contact cards (photo, name, tag, last-contacted), filterable by relationship type, with a detail view per person showing their full linked history.

**Acceptance criteria:** Akash can upload a photo and notes for a recruiter he met, and months later ask "who was that recruiter from Company X again" and get the correct card back, photo included.

### 4.35 Daily Journal / Reflection Capture — [P1]

A deliberately reflective capture surface, distinct from the quick capture inbox (§4.16) — quick capture is for stray actionable thoughts; journaling is for how the day/moment actually felt, with no expectation of triage or action.

- Voice or text end-of-day (or any-time) reflection entries, captured with zero required structure.
- Stored as episodic memory, browsable historically in a dedicated dashboard Journal view (chronological, scrollable, searchable).
- Should never be auto-converted into tasks or nudges — journaling must remain a judgment-free space, clearly separated from the productivity-oriented parts of the system.
- Feeds the memory graph so reflective context (mood, sentiment, notable events in Akash's own words) can resurface naturally in later conversations and in retrospectives/year-in-review (§4.37), without Akash having to re-explain how a period of time felt.

### 4.36 Milestone & Anniversary Awareness — [P2]

- Track meaningful dates beyond deadlines and renewals: birthdays (for people in the Relationships layer, §4.34), personal milestones (e.g., "one year since starting at Hitwicket"), and any other date Akash wants remembered.
- Proactive, low-frequency surfacing on the relevant day — a nudge, not a notification flood.
- Milestones should be linkable to Person entities and to the memory graph generally, so an anniversary nudge can carry real context ("it's been a year since you joined — here's what's changed since then") rather than being a bare date reminder.

### 4.37 Year-in-Review / Life Narrative Generation — [P2]

The highest-order "second brain" feature — proof, once a year (or optionally quarterly), that the system has genuinely been paying attention.

- An auto-generated, actually-written narrative summary — not just stats — synthesizing across the full memory graph: placement journey, habits/goals progress, relationships, journal entries, notable retrospective data, gym/health consistency, and any major milestones.
- Should read like a coherent story of the period, not a bulleted report — this is meant to be genuinely enjoyable to read back, not another dashboard export.
- Stored and browsable historically, so over multiple years this becomes an actual longitudinal life archive generated from lived data rather than something Akash has to write himself.
- Should be explicit about its sourcing (which memories/entries it drew from) so it stays grounded and auditable rather than inventing narrative flourishes not backed by real data.

---

## 5. Non-Functional Requirements

- **Latency:** voice interactions must feel conversational (sub-second perceived response start where feasible); dashboard views should load near-instantly for cached/local data.
- **Privacy & data ownership:** self-hosted by default; no data should leave Akash's control except to the LLM/voice providers strictly necessary for inference, and that should be configurable/swappable (BYOK-style, consistent with OpenClaw's model).
- **Security:** browser automation runs in isolated profiles; Gateway/control ports never exposed publicly without authentication; Tier 2 actions always require explicit, unambiguous approval.
- **Extensibility:** new memory types, new tracker categories, new channels should be addable without re-architecting the core. Favor OpenClaw's existing skill/plugin/MCP patterns over bespoke one-off integrations.
- **Portability:** the memory graph and tracker data must be exportable in an open format (the Graphiti/Neo4j layer supports this; avoid any component that locks data into a proprietary silo).
- **Maintainability:** since this is a lifelong personal system, prefer well-documented, actively maintained open-source components over experimental/abandoned projects. Re-evaluate component choices periodically rather than assuming permanence.

---

## 6. Recommended Technical Approach (non-binding, but strongly preferred starting point)

| Layer | Recommendation | Why |
|---|---|---|
| Core agent / gateway / channels / voice / browser / cron / skills | **OpenClaw** | Already has multi-channel messaging, realtime low-latency voice, CDP browser automation, scheduling, and an MCP-compatible tool/skill ecosystem. Building around it avoids reinventing solved problems. |
| Memory graph | **Graphiti on Neo4j** | Purpose-built temporal knowledge graph with exactly the episodic/semantic/community(≈procedural) structure required; bi-temporal edges support point-in-time queries; sub-300ms retrieval; integratable as an OpenClaw memory tool/MCP server. |
| Graph visualization | Neo4j Bloom, or a custom D3/force-graph frontend reading from Neo4j | Gives the Obsidian-style explorable graph view without inheriting Obsidian's flat-file limitations as the source of truth. |
| Task store | **Todoist**, accessed via MCP | Mature, reliable, well-supported UI/store; OpenClaw's agent layer provides the smart natural-language interface on top rather than reinventing task storage. |
| Placement tracker | Custom-built module (dedicated schema per §4.6), likely its own lightweight database (e.g., Postgres or SQLite) exposed via API to both OpenClaw (for ingestion/automation) and the dashboard | Generic task tools don't model application pipelines well; this needs first-class structure. |
| Email ingestion | **AgentMail** (or equivalent forwarding address) wired as an OpenClaw channel/skill | Matches the stated intent — forward mail in, let the agent parse/act. |
| Calendar | Google Calendar, via existing OpenClaw Google Workspace integration | Already supported; avoid a separate calendar system. |
| Dashboard | Custom web frontend (framework-agnostic — React is a reasonable default) querying: OpenClaw Gateway API, Neo4j, Todoist API, Placement Tracker API, Document Vault, Search index | No single existing product provides this unified, interactive view; this is the one component that must be built bespoke. |

**Note on Homepage / Glance for the dashboard:** both were evaluated and are excellent, polished projects — but for a different job. Both are fundamentally **read-only, glanceable "start page" aggregators**: YAML-configured, refresh-on-load (Glance doesn't poll live), and Homepage's own contributor guidelines explicitly state widgets should surface information and *not perform write actions*. This system needs a genuinely interactive UI — editing tasks, approving Tier 2 actions, exploring/editing the memory graph, triaging the quick-capture inbox, updating placement tracker entries. That rules them out as the *primary* dashboard.

Where they're still useful: either one makes a very good **secondary "front porch" landing page** — a fast, pretty overview screen (today's briefing, quick links, at-a-glance stats surfaced via their custom-API widget types) that links out to the real interactive dashboard for anything requiring action. This is optional polish, not a substitute for the custom-built primary dashboard in §4.15.

**Note on Obsidian:** it can optionally serve as a human-readable daily-log mirror synced *into* the graph, but should not be treated as the memory system's source of truth — it lacks the temporal, relational, and query capabilities Graphiti/Neo4j provides natively.

---

## 7. Data Model Summary (for implementer reference)

Minimum viable entities across the system:

- **MemoryNode** (episodic/semantic/procedural type, content, timestamps: event time + ingestion time, validity interval, source reference)
- **MemoryEdge** (relationship type, source/target node, validity interval, confidence)
- **Task** (title, category, priority, due date, status, source, recurrence rule)
- **Application** (full schema per §4.6)
- **GymLogEntry** (date, type, notes)
- **SupplementLogEntry** (date, item, timing note)
- **AuditLogEntry** (timestamp, action taken, tier, approval status, reasoning/source)
- **CalendarEvent** (synced from Google Calendar and/or created by the assistant — OA dates, interviews, reminders)
- **CaptureItem** (raw content, timestamp, source channel, triage status, resolved-to reference once triaged)
- **Document** (filename, type, upload date, extracted text, linked entity references, version label where applicable — e.g., resume v1/v2/v3)
- **SubscriptionEntry** (name, amount, billing cycle, renewal date, category)
- **RetrospectiveSummary** (period type: weekly/monthly, date range, generated content, linked source data references)
- **Habit** (name, target cadence, streak count, longest streak, log history)
- **Goal** (title, description of "done," timeframe, status, linked task references, progress)
- **WatchListItem** (title, type: article/video/book/paper, link, status, tags, captured highlights/notes)
- **Person** (name, photo, relationship type/tag, linked entities e.g. company/application, last-contacted date, notes, linked interaction history)
- **JournalEntry** (timestamp, content, source channel — voice/text)
- **Milestone** (title, date, recurrence — one-time or annual, linked Person/entity reference)
- **LifeNarrative** (period type: yearly/quarterly, date range, generated narrative content, sourced memory references)

---

## 8. Success Criteria

The system is "working as intended" when:
1. Akash can have a natural, low-latency voice conversation with it from any device and get accurate, memory-grounded answers.
2. He never has to manually re-explain context the system has previously been told.
3. The placement tracker is trustworthy enough that he checks it instead of his inbox to know what's due and when.
4. Proactive nudges feel helpful, not annoying — and are tunable when they're not.
5. Nothing irreversible happens without his explicit approval, and he can always see why the system did what it did.
6. The whole system remains extensible — adding a new connector, memory type, or dashboard view doesn't require rearchitecting.
7. The intelligence layer (§4.24–4.33) genuinely surprises him occasionally with useful, grounded observations or preparation he didn't ask for — not just fast retrieval of things he explicitly requested.
8. A year from now, the year-in-review narrative reads as an accurate, recognizable account of his year — proof the system was actually paying attention the whole time.

---

## 9. Open Questions / Decisions Deferred to Implementation

These are intentionally left open for the build phase — flag and resolve them early rather than assuming defaults silently:
- Self-hosting environment (home server / VPS / Mac mini) — affects always-on reliability and browser automation setup.
- Choice of LLM provider(s) for the OpenClaw agent core and for the Realtime voice provider (OpenAI vs. Google Live vs. others) — cost/quality tradeoffs to revisit periodically.
- Exact dashboard framework/hosting.
- Backup/disaster-recovery strategy for the Neo4j memory graph and placement tracker DB — this is irreplaceable personal data and must not be an afterthought.
- Photo storage strategy for the Relationships layer (§4.34) — local file storage vs. object storage, and how it's included in the backup strategy above.
- Journal entry privacy handling (§4.35) — whether journal content gets any additional access/encryption treatment beyond the rest of the memory graph, given its more personal nature.

---

*End of document. Treat this SRS as authoritative context for any future architecture, implementation, or AI-assisted build session on this project.*
