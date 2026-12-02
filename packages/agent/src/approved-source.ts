import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, resolve, sep } from 'node:path';
import { z } from 'zod';
import { digestJSON } from '../../core/journey-schema.js';

export const revisionSchema = z.string().regex(/^[0-9a-f]{40}$/);
export const sourcePathSchema = z.string().max(200).regex(/^[A-Za-z0-9_-][A-Za-z0-9_.\/-]*\.(?:html|css|js|mjs)$/);

const protectedPart = /^(?:\.|test|tests|verify|verification|runner|guardian|policy|workflows?|node_modules|scripts|config|security|secrets?|credentials?|lockfiles?|package)/i;
const potentialSecret = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9_]{20,}|AIza[a-zA-Z0-9_-]{30,})\b|\b(?:api[_-]?key|secret[_-]?token|password)\s*[:=]\s*['"][^'"]{8,})/i;

export function safeSourcePath(value: string) {
  return sourcePathSchema.safeParse(value).success && value.split('/').every(part =>
    part.length > 0 && !protectedPart.test(part) && !/(?:\.test|\.spec|\.config)\./i.test(part));
}

function git(repo: string, ...args: string[]) {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', repo, ...args], {
    encoding: 'utf8', timeout: 12_000, maxBuffer: 150_000,
    env: { PATH: process.env.PATH || '/bin:/usr/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd();
}

export function assertPinnedRepo(repo: string, revision: string): void {
  if (!isAbsolute(repo) || !revisionSchema.safeParse(revision).success
    || realpathSync(repo) !== realpathSync(git(repo, 'rev-parse', '--show-toplevel'))
    || git(repo, 'rev-parse', 'HEAD') !== revision
    || git(repo, 'status', '--porcelain', '--untracked-files=normal')) {
    throw new Error('The approved Git checkout must be clean and at the exact pinned revision.');
  }
}

export function staticRoot(repo: string, subdirectory: string) {
  const directory = realpathSync(repo);
  const full = resolve(directory, subdirectory);
  if ((full !== directory && !full.startsWith(directory + sep)) || realpathSync(full) !== full
    || !lstatSync(full).isDirectory()) throw new Error('The approved static directory is unavailable.');
  return full;
}

export function readApprovedSource(repo: string, allowed: readonly string[], filename: string): string {
  if (!safeSourcePath(filename) || !allowed.includes(filename)) throw new Error('Source path is outside approved scope.');
  const full = resolve(realpathSync(repo), filename);
  if (realpathSync(full) !== full) throw new Error('Source symlinks are outside approved scope.');
  const stat = lstatSync(full);
  if (!stat.isFile() || stat.size > 96 * 1024) throw new Error('Source file is not a bounded regular file.');
  const text = readFileSync(full, 'utf8');
  if (potentialSecret.test(text) || text.includes('\0')) throw new Error('Source disclosure rejected by the content filter.');
  return text;
}

export const editSchema = z.strictObject({
  path: sourcePathSchema,
  startLine: z.number().int().min(1).max(20000),
  endLine: z.number().int().min(1).max(20000),
  replacement: z.string().max(8700),
});

export type Edit = z.infer<typeof editSchema>;
export type SourceChange = { path: string; before: string; after: string };
export type Patch = { baseRevision: string; contractHash: string; changes: SourceChange[] };

export function preparePatch(repo: string, allowed: readonly string[], revision: string, contractHash: string, edits: Edit[]): Patch {
  assertPinnedRepo(repo, revision);
  const changes = [];
  let totalLines = 0;
  for (const path of new Set(edits.map(edit => edit.path))) {
    const before = readApprovedSource(repo, allowed, path);
    const lines = before.split('\n');
    const replacements = edits.filter(edit => edit.path === path).sort((a, b) => b.startLine - a.startLine);
    let nextBoundary = lines.length + 1;
    for (const edit of replacements) {
      if (edit.endLine < edit.startLine || edit.endLine >= nextBoundary || potentialSecret.test(edit.replacement)) {
        throw new Error('The patch preimage range is invalid or overlaps another edit.');
      }
      const lineCount = edit.endLine - edit.startLine + 1;
      const replacement = edit.replacement === '' ? [] : edit.replacement.split('\n');
      if (lines.slice(edit.startLine - 1, edit.endLine).join('\n') === edit.replacement) {
        throw new Error('A patch edit must change the approved source.');
      }
      totalLines += lineCount + replacement.length;
      if (totalLines > 120) throw new Error('The candidate exceeds the repair size limit.');
      lines.splice(edit.startLine - 1, lineCount, ...replacement);
      nextBoundary = edit.startLine;
    }
    changes.push({ path, before, after: lines.join('\n') });
  }
  return { baseRevision: revision, contractHash, changes };
}

export function previewPatch(patch: Patch) {
  const hash = digestJSON(patch);
  return { hash, baseRevision: patch.baseRevision, contractHash: patch.contractHash, changes: patch.changes.map(change => {
    const before = change.before.split('\n');
    const after = change.after.split('\n');
    let first = 0;
    while (first < before.length && first < after.length && before[first] === after[first]) first++;
    let suffix = 0;
    while (suffix < before.length - first && suffix < after.length - first
      && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
    return { path: change.path, fromLine: first + 1, removed: before.slice(first, before.length - suffix),
      added: after.slice(first, after.length - suffix) };
  }) };
}

export function applyInWorktree(repo: string, allowed: readonly string[], worktree: string, patch: Patch, approvalHash: string,
  currentRevision: string, frozenContractHash: string, signal: AbortSignal) {
  assertPinnedRepo(repo, currentRevision);
  if (digestJSON(patch) !== approvalHash || patch.baseRevision !== currentRevision || patch.contractHash !== frozenContractHash) {
    throw new Error('Approval is stale for this patch, contract, or revision.');
  }
  for (const change of patch.changes) {
    if (readApprovedSource(repo, allowed, change.path) !== change.before) throw new Error('A source preimage changed since review.');
    git(repo, 'ls-files', '--error-unmatch', '--', change.path);
  }
  signal.throwIfAborted();
  git(repo, 'worktree', 'add', '--detach', '--', worktree, currentRevision);
  assertPinnedRepo(worktree, currentRevision);
  for (const change of patch.changes) {
    if (readApprovedSource(worktree, allowed, change.path) !== change.before) throw new Error('The isolated checkout differs from the reviewed preimage.');
  }
  signal.throwIfAborted();
  for (const change of patch.changes) {
    signal.throwIfAborted();
    writeFileSync(resolve(worktree, change.path), change.after);
  }
  return approvalHash;
}
