# Dum-E Canonical Memory Projection

## Canonical Sources

OpenClaw workspace memory remains authoritative. The app reads only:

```text
~/.openclaw/workspace/memory/MEMORY.md
~/.openclaw/workspace/memory/YYYY-MM-DD.md
```

Other files, including `agentmail-inbox.md`, are excluded. Path traversal, nested paths, symlinks escaping the memory directory, and arbitrary workspace files are rejected.

## Projection

`backend/memory-projection.js` parses headings, list items, and paragraphs into rebuildable display entries with:

- Stable content-derived ID
- Long-term or daily source type
- Source file and line
- Daily date when applicable
- Heading/section
- Content and hashtags
- Content hash
- Source modification time

The projection is cached only while the allowlisted file signatures remain unchanged. It is never copied into `data/store.json`.

## Search

Semantic search uses the real OpenClaw memory index:

```text
openclaw memory search --agent main --query <query> --max-results <limit> --json
```

Search results are filtered again through the same source allowlist before reaching the browser. Every displayed result carries a source citation.

## Remember Flow

The browser posts a memory request to the app backend. The backend creates a real turn in the stable Dum-E dashboard session instructing Dum-E to apply workspace memory rules. Dum-E decides whether the information belongs in daily or curated long-term memory.

After completion, the backend reindexes OpenClaw memory and invalidates the derived projection cache. The browser never writes memory files directly.

## Forget And Correction

Forget and correction require explicit UI confirmation. The request is routed through Dum-E with the selected source citation. Dum-E applies workspace privacy rules and must preserve unrelated content. The app then reindexes and refreshes the projection.

## Legacy App Memory

Existing `memoryNodes` and `memoryEdges` remain preserved and appear under “Legacy app memory.” They are not automatically imported and do not compete with canonical OpenClaw memory.
