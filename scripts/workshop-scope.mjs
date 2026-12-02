import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import contract from '../fixtures/workshop/contract.json' with { type: 'json' };

const output = resolve(process.argv[2] ?? '.tablift-runs/example');
mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
mkdirSync(output, { recursive: false, mode: 0o700 });
const repo = resolve(output, 'source');
mkdirSync(repo);
copyFileSync(new URL('../fixtures/workshop/before/index.html', import.meta.url), resolve(repo, 'index.html'));
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
git('init', '-q');
git('add', 'index.html');
git('-c', 'user.name=TABLIFT fixture', '-c', 'user.email=tablift@example.invalid', 'commit', '-qm', 'Pin workshop sample');

const scope = {
  objective: contract.expected, repo, revision: git('rev-parse', 'HEAD'), publicRoot: '.', route: '/',
  target: contract.target, checks: contract.checks, localActivation: true, source: ['index.html'],
  evidence: [{ id: 'reviewed-objective', observation: 'The worksheet asks whether ordinary Tab can reach Continue and whether Enter advances confirmation.' }],
  provider: { kind: 'ollama', model: process.env.TABLIFT_LOCAL_MODEL ?? 'qwen3.5:4b' },
  budgets: { modelCalls: 10, toolCalls: 12, attempts: 2, activeMs: 330000, inputTokens: 24000, outputTokens: 6600 },
};
writeFileSync(resolve(output, 'scope.json'), JSON.stringify(scope, null, 2) + '\n', { mode: 0o600 });
console.log('Scope saved. Review it with the mission scope command.');
