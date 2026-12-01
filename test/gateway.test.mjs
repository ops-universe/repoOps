import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {actionDigest,executeApproved,FileExecutionStore} from '../src/gateway.mjs';

async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'repoops-gateway-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const action={repository:'example/repo',repositoryId:42,kind:'issue',head:'a'.repeat(40),payload:'bounded example'};
 const approval={id:'b'.repeat(64),digest:actionDigest(action),expiresAt:2000};
 const repo={name:'example/repo',id:42,mode:'issues'};
 let writes=0;
 const adapter={snapshot:async()=>({meta:{id:42,full_name:'example/repo',archived:false},sha:action.head}),execute:async()=>++writes};
 const args={action,approval,repo,adapter,store:new FileExecutionStore(directory),clock:()=>1000};
 return {args,directory,writes:()=>writes};
}
test('exact approval executes once across store instances',async t=>{
 const f=await fixture(t);
 assert.equal(await executeApproved(f.args),1);
 await assert.rejects(executeApproved({...f.args,store:new FileExecutionStore(f.directory)}));
 assert.equal(f.writes(),1);
 assert.equal(await readFile(join(f.directory,f.args.approval.id+'.outcome'),'utf8'),'completed');
});
test('denies changed payload, expiry, policy, stale evidence and repository identity',async t=>{
 const f=await fixture(t),a=f.args;
 await assert.rejects(executeApproved({...a,action:{...a.action,payload:'changed'}}));
 await assert.rejects(executeApproved({...a,clock:()=>2000}));
 await assert.rejects(executeApproved({...a,repo:{...a.repo,mode:'observe'}}));
 await assert.rejects(executeApproved({...a,repo:{...a.repo,id:43}}));
 await assert.rejects(executeApproved({...a,adapter:{...a.adapter,snapshot:async()=>({meta:{id:42,full_name:'example/repo',archived:false},sha:'c'.repeat(40)})}}));
 assert.equal(f.writes(),0);
});
test('reservation blocks concurrent execution',async t=>{
 const f=await fixture(t);
 const lock=await f.args.store.reserve(42);
 await assert.rejects(executeApproved(f.args));
 await lock.release();
 assert.equal(f.writes(),0);
});
test('uncertain result consumes authorization and prevents retry',async t=>{
 const f=await fixture(t);
 await assert.rejects(executeApproved({...f.args,adapter:{...f.args.adapter,execute:async()=>{throw Error('network')}}}),/uncertain/);
 assert.equal(await readFile(join(f.directory,f.args.approval.id+'.outcome'),'utf8'),'uncertain');
 await assert.rejects(executeApproved(f.args));
 assert.equal(f.writes(),0);
});
