import { validateRepo } from './core.mjs';
const ownerPattern=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
export async function inventory(api, {owners,maxRepositories=500}={}) {
 if(!Array.isArray(owners)||!owners.length||owners.length>20||!Number.isInteger(maxRepositories)||maxRepositories<1||maxRepositories>5000)throw Error('Invalid inventory bounds');
 const seen=new Set(), ids=new Set(), repositories=[];
 for(const owner of owners){
  if(typeof owner!=='string'||!ownerPattern.test(owner)||seen.has(owner.toLowerCase()))throw Error('Invalid or duplicate owner');
  seen.add(owner.toLowerCase());
  const rows=await api.pages('/orgs/'+owner+'/repos?type=all');
  for(const row of rows){
   validateRepo(row.full_name);
   if(row.full_name.split('/')[0].toLowerCase()!==owner.toLowerCase()||!Number.isSafeInteger(row.id)||row.id<1||ids.has(row.id)||!['public','private','internal'].includes(row.visibility)||typeof row.archived!=='boolean'||typeof row.fork!=='boolean'||typeof row.default_branch!=='string'||!row.default_branch)throw Error('Invalid inventory evidence');
   ids.add(row.id);
   if(repositories.length>=maxRepositories)throw Error('Inventory budget exceeded');
   repositories.push({id:row.id,name:row.full_name,visibility:row.visibility,archived:row.archived,fork:row.fork,defaultBranch:row.default_branch});
  }
 }
 repositories.sort((a,b)=>a.name.toLowerCase().localeCompare(b.name.toLowerCase(),'en'));
 return {schemaVersion:1,scope:'organization-repositories-visible-to-credential',repositories};
}
export function publicInventory(report){
 if(report?.schemaVersion!==1||!Array.isArray(report.repositories))throw Error('Invalid inventory report');
 return {...report,scope:'public-repositories-only',repositories:report.repositories.filter(r=>r.visibility==='public').map(r=>({...r}))};
}
