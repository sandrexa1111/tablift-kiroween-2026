import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { createWorkspace } from '../apps/mission/workspace.js';

test('loopback workspace enforces its session, origin, project and approval boundary', async () => {
  const temp = mkdtempSync(resolve(tmpdir(), 'tablift-bridge-'));
  const dist = resolve(temp, 'dist');
  mkdirSync(resolve(dist, 'assets'), { recursive: true });
  writeFileSync(resolve(dist, 'index.html'), '<!doctype html><title>TABLIFT bridge</title>');
  writeFileSync(resolve(temp, 'outside.txt'), 'outside-dist');
  symlinkSync(resolve(temp, 'outside.txt'), resolve(dist, 'assets', 'outside.txt'));
  const starter = resolve(temp,'starter');
  execFileSync(process.execPath,['scripts/workshop-scope.mjs',starter]);
  const scope = JSON.parse(readFileSync(resolve(starter, 'scope.json'), 'utf8'));
  const options = { projects: [{ id:'workshop',label:'Workshop',scope }], stateRoot:resolve(temp,'state'),dist };
  const server = await createWorkspace(options);

  try {
    const { origin } = server;
    const token = new URL(server.url).hash.slice('#live='.length);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const auth = { Authorization: 'Bearer ' + token };
    const get = (route: string, extra?: Record<string,string>) =>
      fetch(origin + route,{ headers:{...auth,...extra} });
    const post = (body: object, extra?: Record<string,string>, project = 'workshop') =>
      fetch(origin + '/api/actions?project=' + project,{ method:'POST',
        headers:{...auth,Origin:origin,'Content-Type':'application/json',...extra},body:JSON.stringify(body) });

    const page = await get('/');
    assert.equal(page.status,200);
    assert.match(page.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(page.headers.get('access-control-allow-origin'),null);
    assert.equal((await get('/assets/outside.txt')).status,404);
    assert.equal((await fetch(origin + '/api/projects')).status,401);
    assert.equal((await fetch(origin + '/api/proof?project=workshop')).status,401);
    assert.equal((await get('/api/projects',{ Authorization:'Bearer ' + 'E'.repeat(43) })).status,401);
    assert.equal((await get('/api/projects',{ Origin:'https://example.invalid' })).status,403);
    assert.equal((await get('/api/projects',{ 'Sec-Fetch-Site':'cross-site' })).status,403);
    assert.equal((await get('/api/mission?project=unapproved')).status,404);
    assert.equal(await new Promise((ok,reject)=> {
      const wrongHost = request(origin + '/api/projects',{ headers:{...auth,Host:'wrong.invalid'} }, response=>{
        response.resume();
        ok(response.statusCode);
      });
      wrongHost.on('error',reject);
      wrongHost.end();
    }),403);

    const scopes = await (await get('/api/projects')).json() as {scopeHash:string; scope:object}[];
    const [{ scopeHash, scope: review }] = scopes;
    assert.equal(JSON.stringify(scopes).includes(starter),false);
    assert.equal('repo' in review,false);
    const init = {kind:'init',project:'workshop',hash:scopeHash};
    assert.equal((await post(init,{ Origin:'https://example.invalid' })).status,403);
    assert.equal((await post(init,{ Origin:'' })).status,403);
    assert.equal((await post(init,{},'other')).status,404);
    assert.equal((await post({...init,repo:starter})).status,400);
    assert.equal((await post({...init,hash:'0'.repeat(64)})).status,409);
    assert.equal((await post(init)).status,201);
    assert.equal((await get('/api/proof?project=workshop')).status,409);
    assert.equal((await post(init)).status,409);
    assert.equal((await post({kind:'approve-patch',hash:'1'.repeat(64)})).status,202);
    await new Promise(resolve=>setTimeout(resolve,150));
    const mission = await (await get('/api/mission?project=workshop')).json() as {
      error?: string; receipt: {phase:string; approvals: {subject:string}[]}
    };
    assert.match(mission.error ?? '',/approval/i);
    assert.equal(mission.receipt.phase,'SCOPE_APPROVED');
    assert.deepEqual(mission.receipt.approvals.map(approval=>approval.subject),['scope']);
    await assert.rejects(createWorkspace({...options,projects:[{
      id:'cloud',label:'Cloud',scope:{...scope,provider:{kind:'gemini',model:'gemini-4-neon'}},
    }]}),/explicit consent/);
  } finally {
    await server.close();
    rmSync(temp,{force:true,recursive:true});
  }
});
