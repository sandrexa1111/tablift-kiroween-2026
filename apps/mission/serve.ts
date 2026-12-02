import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { scopeSchema } from '../../packages/agent/src/mission-controller.js';
import { createWorkspace } from './workspace.js';

async function main() {
  const { values } = parseArgs({ options: {
    scope: { type: 'string', multiple: true }, 'state-root': { type: 'string' },
    port: { type: 'string' }, 'confirm-cloud': { type: 'boolean' },
  } });
  const dist = resolve('apps/web/dist');
  if (!existsSync(resolve(dist, 'index.html'))) {
    execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
  }
  const starter = resolve('.tablift-local/workspace-workshop');
  const defaultScope = resolve(starter, 'scope.json');
  if (!values.scope && !existsSync(defaultScope)) {
    execFileSync(process.execPath, ['scripts/workshop-scope.mjs', starter], { stdio: 'inherit' });
  }
  const workspace = await createWorkspace({
    projects: (values.scope ?? [defaultScope]).map((filename, index) => {
      const file = readFileSync(resolve(filename));
      if (file.length > 32_768) throw new Error('Scope file exceeds 32 KiB.');
      const scope = scopeSchema.parse(JSON.parse(file.toString('utf8')));
      const isStarter = !values.scope;
      const label = isStarter ? 'Workshop registration' : basename(scope.repo).replace(/[\x00-\x1f]/g, ' ').slice(0, 100);
      return { id: isStarter ? 'workshop' : 'project-' + (index + 1), label, scope };
    }),
    dist, stateRoot: resolve(values['state-root'] ?? '.tablift-runs/workspace'),
    port: values.port ? Number(values.port) : undefined, allowCloud: values['confirm-cloud'],
  });
  console.log('Open the private TABLIFT workspace in this browser session:\n' + workspace.url);
  const close = async () => { await workspace.close(); };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Local workspace failed to start.');
  process.exitCode = 2;
});
