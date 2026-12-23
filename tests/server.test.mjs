import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
const root = new URL('../', import.meta.url);
test('server serves only built app and fonts, rejects uploads and source access', async t => {
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,ROSCHERK_PORT:String(port)},stdio:['ignore','pipe','pipe']});
  t.after(()=>child.kill());
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error('Server stopped before listening');})]);
  const base=`http://127.0.0.1:${port}`;
  let response=await fetch(base);assert.equal(response.status,200);assert.match(await response.text(),/Росчерк/);
  response=await fetch(base+'/fonts/BadScript-Regular.ttf');assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'font/ttf');
  for(const path of ['/package.json','/src.js','/.git/config','/%2e%2e%2fpackage.json']){response=await fetch(base+path);assert.ok([403,404].includes(response.status),path);}
  response=await fetch(base,{method:'POST',body:'private document'});assert.equal(response.status,405);
  response=await fetch(base,{method:'HEAD'});assert.equal(response.status,200);assert.equal((await response.arrayBuffer()).byteLength,0);
});
