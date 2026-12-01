import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { validateRepo } from './core.mjs';
import { permit } from './policy.mjs';

const shaPattern = /^[a-f0-9]{40}$/;
const idPattern = /^[a-f0-9]{64}$/;
function digest(value) { return createHash('sha256').update(value).digest('hex'); }
function validate(action) {
  if (!action || !['issue','pr'].includes(action.kind) || !shaPattern.test(action.head) ||
      typeof action.payload !== 'string' || Buffer.byteLength(action.payload)>16384 ||
      !action.payload.length || !Number.isSafeInteger(action.repositoryId) || action.repositoryId<1)
    throw Error('Invalid bounded action');
  return {repository:validateRepo(action.repository).toLowerCase(),repositoryId:action.repositoryId,
    kind:action.kind,head:action.head,payloadDigest:digest(action.payload)};
}
export function actionDigest(action) { return digest(JSON.stringify(validate(action))); }

// Approval records must originate from a trusted operator-owned store, never model output.
export async function executeApproved({action,approval,repo,store,adapter,clock=Date.now}) {
  const target=validate(action);
  const now=clock();
  if (!Number.isSafeInteger(now) || !approval || !idPattern.test(approval.id) ||
      approval.digest!==actionDigest(action) || !Number.isSafeInteger(approval.expiresAt) ||
      approval.expiresAt<=now || approval.expiresAt-now>900000 ||
      repo?.name?.toLowerCase()!==target.repository || repo?.id!==target.repositoryId ||
      !permit(repo,target.kind)) throw Error('Authorization denied');
  const reservation=await store.reserve(target.repositoryId);
  try {
    const fresh=await adapter.snapshot(target.repository);
    if(fresh?.meta?.id!==target.repositoryId || fresh?.meta?.full_name?.toLowerCase()!==target.repository ||
       fresh?.sha!==target.head || fresh?.meta?.archived!==false)throw Error('Stale or mismatched repository evidence');
    if(clock()>=approval.expiresAt)throw Error('Authorization expired');
    await store.consume(approval.id,{target,startedAt:now});
    // Mark consumed before the external boundary. Unknown outcomes are never retried automatically.
    let result;
    try { result=await adapter.execute(Object.freeze({...target,payload:action.payload})); }
    catch { await store.outcome(approval.id,'uncertain'); throw Error('Execution uncertain; reconcile independently'); }
    await store.outcome(approval.id,'completed');
    return result;
  } finally { await reservation.release(); }
}

// Local single-host filesystem store. Directory must be private and operator-controlled.
export class FileExecutionStore {
  constructor(directory){this.directory=directory;}
  async prepare(){await mkdir(this.directory,{recursive:true,mode:0o700});}
  async reserve(id){
    if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid repository ID');
    await this.prepare();
    const path=join(this.directory,'repo-'+id+'.lock');
    await writeFile(path,'reserved',{flag:'wx',mode:0o600});
    return {release:()=>unlink(path)};
  }
  async consume(id,record){
    if(!idPattern.test(id))throw Error('Invalid approval ID');
    await this.prepare();
    await writeFile(join(this.directory,id+'.consumed'),JSON.stringify(record),{flag:'wx',mode:0o600});
  }
  async outcome(id,status){
    if(!idPattern.test(id)||!['completed','uncertain'].includes(status))throw Error('Invalid outcome');
    await readFile(join(this.directory,id+'.consumed'));
    await writeFile(join(this.directory,id+'.outcome'),status,{flag:'wx',mode:0o600});
  }
}
