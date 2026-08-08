import { promises as fs } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

async function compatibleNodeBin() {
  if (process.env.OPENCLAW_NODE_BIN) return process.env.OPENCLAW_NODE_BIN;

  const versionsRoot = path.join(process.env.HOME || '', '.nvm', 'versions', 'node');
  try {
    const versions = await fs.readdir(versionsRoot);
    const compatible = versions
      .filter((version) => /^v(?:22|24|25)\./.test(version))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    return compatible ? path.join(versionsRoot, compatible, 'bin') : null;
  } catch {
    return null;
  }
}

export async function runProcess(command, args, options = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const nodeBin = await compatibleNodeBin();
  const env = {
    ...process.env,
    ...(options.env || {}),
    PATH: nodeBin ? `${nodeBin}:${process.env.PATH || ''}` : process.env.PATH,
  };

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      reject(error);
    };

    const abort = () => {
      child.kill('SIGTERM');
      fail(Object.assign(new Error('OpenClaw command cancelled'), { code: 'CANCELLED' }));
    };

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 1_000).unref();
      fail(Object.assign(new Error(`OpenClaw command timed out after ${timeoutMs}ms`), { code: 'TIMEOUT' }));
    }, timeoutMs);

    options.signal?.addEventListener('abort', abort, { once: true });
    child.on('error', fail);
    child.stdout.on('data', (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > maxOutputBytes) {
        child.kill('SIGTERM');
        fail(Object.assign(new Error('OpenClaw command output exceeded the safe limit'), { code: 'OUTPUT_LIMIT' }));
        return;
      }
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes <= maxOutputBytes) stderr += chunk.toString('utf8');
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      if (code !== 0) {
        const error = new Error(stderr.trim() || `OpenClaw exited with code ${code}`);
        error.code = 'COMMAND_FAILED';
        error.exitCode = code;
        reject(error);
        return;
      }
      resolve({ stdout, stderr, exitCode: code });
    });
  });
}

export async function runJsonProcess(command, args, options = {}) {
  const result = await runProcess(command, args, options);
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw Object.assign(new Error('OpenClaw returned invalid JSON'), { code: 'INVALID_JSON' });
  }
}
