import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { parse } from 'acorn';

const require = createRequire(import.meta.url);
const compiler = join(dirname(require.resolve('typescript/package.json')), 'lib/tsc.js');

export function checkFunctionReplacement(original: string, replacement: string) {
  const declaration = original.split('\n')[0];
  if (replacement.split('\n')[0] !== declaration) throw new Error('The original function declaration must remain exact.');
  const statements = parse(replacement, { ecmaVersion: 'latest', sourceType: 'module' }).body;
  const node = statements[0];
  const definition = node?.type === 'ExportNamedDeclaration' ? node.declaration : node;
  if (statements.length !== 1 || definition?.type !== 'FunctionDeclaration' || definition.end !== replacement.trimEnd().length) {
    throw new Error('The candidate must contain exactly the approved function and no sibling code.');
  }
}

export function extractSourceFunctions(source: string) {
  const tree = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const functions = new Map<string,string>();
  let state: string | undefined;
  for (const statement of tree.body) {
    if (statement.type === 'VariableDeclaration' && !state && statement.kind !== 'var' && statement.declarations.length === 1) {
      const { id, init } = statement.declarations[0];
      const container = init?.type === 'NewExpression' && init.callee.type === 'Identifier' &&
        ['Map', 'WeakMap', 'Set', 'WeakSet'].includes(init.callee.name) && init.arguments.length === 0;
      if (id.type === 'Identifier' && (init?.type === 'Literal' && init.value === null || container)) {
        state = source.slice(statement.start, statement.end);
        continue;
      }
    }
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (node?.type !== 'FunctionDeclaration' || !node.id || functions.has(node.id.name)) {
      throw new Error('Return one complete declaration per requested function and at most one simple private state declaration.');
    }
    functions.set(node.id.name,source.slice(statement.start,statement.end));
  }
  if (!functions.size) throw new Error('The model returned no JavaScript functions.');
  return { functions, state };
}

export function narrowSourceEdit(before: string, after: string, firstLine: number) {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  let head = 0;
  while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) head++;
  let tail = 0;
  while (tail < oldLines.length - head && tail < newLines.length - head &&
      oldLines[oldLines.length - tail - 1] === newLines[newLines.length - tail - 1]) tail++;
  if (head + tail === oldLines.length) {
    if (head) head--;
    else tail--;
  }
  return { startLine: firstLine + head, endLine: firstLine + oldLines.length - tail - 1,
    replacement: newLines.slice(head,newLines.length - tail).join('\n') };
}

export function syntaxIssue(source: string) {
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: source, timeout: 3000, encoding: 'utf8',
  });
  if (result.status === 0) return undefined;
  const error = /^SyntaxError: (.{1,140})$/m.exec(result.stderr ?? '')?.[1] ?? 'JavaScript source did not parse.';
  const line = /\]:(\d+)\r?\n([^\r\n]*)/.exec(result.stderr ?? '');
  return line ? error + ' on line ' + line[1] + ' near ' + line[2].trim().slice(0, 100) : error;
}

function freeIdentifiers(directory: string, source: string) {
  const name = join(directory, 'scope.mjs');
  writeFileSync(name, source);
  const result = spawnSync(process.execPath, [compiler, '--ignoreConfig', '--allowJs', '--checkJs', '--noEmit',
    '--skipLibCheck', '--lib', 'es2024,dom,dom.iterable', '--module', 'nodenext', '--pretty', 'false', name],
    { cwd: directory, timeout: 6000, encoding: 'utf8', maxBuffer: 128 * 1024 });
  if (result.error || result.signal || (result.status !== 0 && result.status !== 2 && result.status !== 1)) {
    throw new Error('JavaScript scope validation could not run.');
  }
  return (result.stdout ?? '').split('\n').flatMap(line => {
    const diagnostic = /error TS(?:2304|2552|18004): (.+)/.exec(line)?.[1];
    return diagnostic ? [diagnostic] : [];
  });
}

/** Compare preimages and candidates without importing or executing them. */
export function identifierCheck(original: string) {
  const directory = mkdtempSync(join(tmpdir(), 'tablift-js-'));
  let existing: Map<string, number>;
  try {
    existing = new Map<string, number>();
    for (const diagnostic of freeIdentifiers(directory, original)) {
      existing.set(diagnostic, (existing.get(diagnostic) ?? 0) + 1);
    }
    return {
      compare(candidate: string) {
        const remaining = new Map(existing);
        return freeIdentifiers(directory, candidate).flatMap(diagnostic => {
          const count = remaining.get(diagnostic) ?? 0;
          if (!count) return [diagnostic];
          remaining.set(diagnostic, count - 1);
          return [];
        });
      },
      close: () => rmSync(directory, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
