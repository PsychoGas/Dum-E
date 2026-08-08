import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const DAILY_FILE = /^\d{4}-\d{2}-\d{2}\.md$/;

function contentId(sourcePath, section, content) {
  return createHash('sha256').update(`${sourcePath}\n${section}\n${content}`).digest('hex').slice(0, 24);
}

function tagsFrom(content) {
  return [...new Set([...content.matchAll(/(?:^|\s)#([\w-]+)/g)].map((match) => match[1].toLowerCase()))];
}

export function isAllowedMemoryPath(value) {
  if (typeof value !== 'string' || value.includes('\0')) return false;
  const normalized = value.replaceAll('\\', '/').replace(/^\.\//, '');
  if (normalized.includes('/') || normalized.includes('..')) return false;
  return normalized === 'MEMORY.md' || DAILY_FILE.test(normalized);
}

export function normalizeMemorySearchResult(result) {
  const rawPath = String(result?.path || result?.sourcePath || result?.file || '').replaceAll('\\', '/');
  const sourcePath = rawPath.startsWith('memory/') ? rawPath.slice('memory/'.length) : path.basename(rawPath);
  if (!isAllowedMemoryPath(sourcePath)) return null;
  return {
    id: result.id || `${sourcePath}:${result.startLine || result.line || 1}`,
    sourcePath,
    sourceLine: result.startLine || result.line || result.lineStart,
    endLine: result.endLine || result.lineEnd,
    score: result.score,
    snippet: result.snippet || result.text || result.content || '',
  };
}

export function parseMemoryMarkdown(content, sourcePath, lastModifiedAt) {
  const lines = String(content || '').split(/\r?\n/);
  const sourceType = sourcePath === 'MEMORY.md' ? 'long-term' : 'daily';
  const date = sourceType === 'daily' ? sourcePath.slice(0, 10) : undefined;
  const entries = [];
  let section = sourceType === 'long-term' ? 'Long-term memory' : date;
  let paragraph = [];
  let paragraphStart = 1;

  const flushParagraph = () => {
    const text = paragraph.join(' ').trim();
    if (text) {
      entries.push({
        id: contentId(sourcePath, section, text),
        sourceType,
        sourcePath,
        sourceLine: paragraphStart,
        date,
        section,
        content: text,
        tags: tagsFrom(text),
        contentHash: createHash('sha256').update(text).digest('hex'),
        lastModifiedAt,
      });
    }
    paragraph = [];
  };

  lines.forEach((line, index) => {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (heading) {
      flushParagraph();
      section = heading[1].trim();
      return;
    }

    const listItem = line.match(/^\s*(?:[-*+] |\d+[.)]\s+)(.+?)\s*$/);
    if (listItem) {
      flushParagraph();
      const text = listItem[1].trim();
      if (!text) return;
      entries.push({
        id: contentId(sourcePath, section, text),
        sourceType,
        sourcePath,
        sourceLine: index + 1,
        date,
        section,
        content: text,
        tags: tagsFrom(text),
        contentHash: createHash('sha256').update(text).digest('hex'),
        lastModifiedAt,
      });
      return;
    }

    if (!line.trim()) {
      flushParagraph();
      return;
    }

    if (!paragraph.length) paragraphStart = index + 1;
    paragraph.push(line.trim());
  });
  flushParagraph();
  return entries;
}

export class MemoryProjectionService {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.env.OPENCLAW_MEMORY_ROOT || path.join(process.env.HOME || '', '.openclaw', 'workspace', 'memory'));
    this.cache = null;
    this.signature = '';
  }

  async listFiles() {
    const names = await fs.readdir(this.root);
    const allowed = names.filter(isAllowedMemoryPath).sort((a, b) => a === 'MEMORY.md' ? -1 : b.localeCompare(a));
    return Promise.all(allowed.map(async (name) => {
      const absolute = path.join(this.root, name);
      const real = await fs.realpath(absolute);
      if (path.dirname(real) !== this.root) throw Object.assign(new Error('Memory path escaped the allowlisted directory'), { code: 'PATH_NOT_ALLOWED' });
      const stat = await fs.stat(real);
      return {
        path: name,
        sourceType: name === 'MEMORY.md' ? 'long-term' : 'daily',
        date: name === 'MEMORY.md' ? undefined : name.slice(0, 10),
        size: stat.size,
        lastModifiedAt: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs,
      };
    }));
  }

  async readDocument(sourcePath) {
    if (!isAllowedMemoryPath(sourcePath)) throw Object.assign(new Error('Memory document path is not allowlisted'), { code: 'PATH_NOT_ALLOWED' });
    const absolute = path.join(this.root, sourcePath);
    const real = await fs.realpath(absolute);
    if (path.dirname(real) !== this.root) throw Object.assign(new Error('Memory document path is not allowlisted'), { code: 'PATH_NOT_ALLOWED' });
    const [content, stat] = await Promise.all([fs.readFile(real, 'utf8'), fs.stat(real)]);
    return {
      path: sourcePath,
      sourceType: sourcePath === 'MEMORY.md' ? 'long-term' : 'daily',
      date: sourcePath === 'MEMORY.md' ? undefined : sourcePath.slice(0, 10),
      lastModifiedAt: stat.mtime.toISOString(),
      entries: parseMemoryMarkdown(content, sourcePath, stat.mtime.toISOString()),
    };
  }

  async getProjection() {
    const files = await this.listFiles();
    const signature = files.map((file) => `${file.path}:${file.mtimeMs}:${file.size}`).join('|');
    if (this.cache && signature === this.signature) return this.cache;
    const documents = await Promise.all(files.map((file) => this.readDocument(file.path)));
    const entries = documents.flatMap((document) => document.entries);
    this.signature = signature;
    this.cache = {
      generatedAt: new Date().toISOString(),
      fileCount: files.length,
      entryCount: entries.length,
      files: files.map(({ mtimeMs, ...file }) => file),
      entries,
    };
    return this.cache;
  }

  invalidate() {
    this.cache = null;
    this.signature = '';
  }
}

export const memoryProjection = new MemoryProjectionService();
