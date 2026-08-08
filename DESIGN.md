# Dum-E Interface Contract

## Intent

Dum-E is a restrained dark operating surface for the existing OpenClaw agent. Preserve the current visual language and module layout. Integration state must be visible without turning the product into a generic analytics dashboard or a separate chatbot.

## Tokens

- Background: `#111111`
- Surface: `#181818`
- Raised surface: `#202020`
- Border: `#2d2d2d`
- Text: `#f2efe9`
- Muted text: `#a8a29e`
- Primary: `#d4a373`
- Healthy: `#81b29a`
- Warning: `#f2cc8f`
- Error: `#e07a5f`
- Radius: `10px` panels, `8px` controls
- Type: IBM Plex Sans / Source Sans Pro / system sans-serif

## Layout

- Keep the existing 250px sidebar and responsive single-column breakpoint.
- Overview prioritizes Dum-E status, current context, unresolved captures, and recent activity.
- Memory is source-oriented: long-term memory, daily timeline, citations, search, then clearly labeled legacy app memory.
- Bridge is diagnostics, not an event simulator.

## Components And States

- Existing `Panel`, `Chip`, form controls, rows, and cards remain the primitive vocabulary.
- Every asynchronous action exposes running, completed, degraded, or failed state in text.
- Online/degraded/offline use the existing healthy/warning/error colors.
- Source citations are always visible for canonical memory entries.
- Destructive memory correction or forget operations require explicit confirmation.

## Motion

- No decorative motion. Polling updates should not shift layout unexpectedly.

## Responsive Behavior

- Existing `1100px` breakpoint remains authoritative.
- Forms and status grids collapse to one column; no horizontal scrolling is required for core actions.

## Accessibility

- Preserve native controls and keyboard operation.
- Status is expressed in text, not color alone.
- Buttons are disabled while an operation is running.

## Accepted Debt

- The main orchestration view remains in `App.tsx`; secondary life-management views are isolated in `src/components/SecondaryViews.tsx`.
- The UI currently reads a full local snapshot, while all writes use focused resource endpoints.
- JSON remains the local storage format behind validated, versioned, atomic repository writes and timestamped backups.
