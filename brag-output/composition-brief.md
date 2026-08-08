# Hyperframes Composition Brief: Dum-E

## Objective
Create a short launch-style brag video for Dum-E that proves it is a real local control surface for an OpenClaw agent, not a generic chatbot dashboard.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Format: landscape - 1920x1080
- Duration: 21.5 seconds

## Source Material
- Project root: `/home/psycho/projects/Dum-E`
- Primary files read: `index.html`, `src/App.tsx`, `src/styles.css`, `src/seed.ts`, `src/types.ts`, `DESIGN.md`, `Personal-AI-Assistant-SRS.md`, `data/store.json`, `dume-desktop.png`, `dume-mobile.png`
- Product name: Dum-E
- Tagline / strongest claim: `OpenClaw visual body`
- Key UI or visual moment to recreate: the real overview dashboard plus the flow from inbound recruiter signal to structured placement update and audit record
- Copy that must appear verbatim:
  - `Dum-E`
  - `OpenClaw visual body`
  - `Catch me up`
  - `Canonical memory`
  - `Audit trail`
  - `The browser never edits memory files directly.`

## Creative Direction
- Tone preset: polished
- Creative direction: quiet personal-agent control room
- Interpretation: mechanical, restrained, highly legible, and trust-first; large declarative type contrasts with dense but authentic product UI.
- Angle: Dum-E converts multi-channel context into structured action while preserving memory sources, auditability, and explicit human approval.
- Hook: `NOT A CHATBOT.` followed by `A visual body for your agent.`
- Outro / punchline: `IT CAN ACT. YOU STAY IN CONTROL.`
- Avoid:
  - Generic SaaS language
  - Abstract filler visuals
  - Unrelated visual redesign
  - Neon sci-fi styling or decorative motion that conflicts with Dum-E's interface contract

## Visual Identity
- Background: `#111111`
- Text: `#f2efe9`
- Accent: `#d4a373`
- Display font: IBM Plex Sans, with Arial fallback for deterministic local rendering
- Body font: IBM Plex Sans / Source Sans Pro / system sans-serif
- Visual references from the project: 250px dark sidebar, `#181818` panels, `#202020` raised rows, amber primary buttons, green health state, source citations in monospace

## Storyboard
Use the storyboard in `brag-output/brag-plan.md` as the creative contract.

Scene summary:
1. This is different - 3.3s - `NOT A CHATBOT.` hook and visual-body correction
2. Show the thing - 5.44s - actual Dum-E desktop dashboard with real overview labels
3. Signal becomes structure - 4.37s - recruiter email becomes EdgeLabs placement update and Tier 1 audit event
4. Memory with receipts - 4.36s - canonical memory with an attached source citation
5. Human stays in control - 4.03s - explicit Tier 2 approval gate and Dum-E mark

## Audio
- Audio role: sparse professional accents
- Audio arc: low-volume steady bed, restrained system clicks on proof moments, and one warm final bell
- Music: `assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3`
- Music treatment: 0.22 volume with a gentle final fade posture; no ducking because narration is disabled
- Music cue guidance: bundled cue preset at 109.96 BPM; beat-lock major scenes at 8.74s, 13.11s, and 17.47s; use 9.29s, 10.37s, and 11.46s for the readable three-step placement sequence
- Audio-reactive treatment: subtle; existing amber glows and system rules breathe around strong moments only
- Audio-coupled moments:
  - Hook correction - soft impact
  - Dashboard settle - precise click
  - Placement completion - soft impact
  - Final approval gate and mark - warm bell
- SFX selection guidance: low-risk interface clicks and warm low-risk impacts; isolated medium-risk bell only for the close
- SFX analysis guidance: `/home/psycho/.agents/skills/brag/assets/sfx/sfx-analysis.md`; avoid high-frequency repeated sounds
- Exact SFX choice: Hyperframes should choose filenames, timestamps, density, and volume based on the implemented animation.
- Audio files: all selected files are local under `brag-output/composition/assets/`

## Hyperframes Instructions
The composition follows the current `hyperframes-core`, `hyperframes-animation`, `hyperframes-creative`, `hyperframes-keyframes`, and `hyperframes-cli` contracts. `/brag` owns this workflow; do not enter the generic Hyperframes intent interview.

Requirements:
- Show the real `dume-desktop.png` capture and recreate actual UI copy from the source.
- Keep all text readable in the final render.
- Keep the duration at 21.5 seconds.
- Include the planned local music and four restrained SFX cues.
- Preserve exact project colors and avoid treatment that alters UI pixels.
- Use seek-safe, deterministic GSAP motion on one paused timeline.
- Run `hyperframes check` before render.
