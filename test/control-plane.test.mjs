import test from 'node:test';
import assert from 'node:assert/strict';
import {inventory,publicInventory} from '../src/inventory.mjs';
import {migrationLinks} from '../src/migration.mjs';
import {admission} from '../src/cost.mjs';
const row=(id,full_name,visibility='public')=>({id,full_name,visibility,archived:false,fork:false,default_branch:'main'});
test('inventory validates owner and redacts private rows',async()=>{
 const api={pages:async p=>{assert.equal(p,'/orgs/example/repos?type=all');return [row(2,'example/z','private'),row(1,'example/a')]}};
 const r=await inventory(api,{owners:['example']});
 assert.deepEqual(r.repositories.map(x=>x.id),[1,2]);
 assert.deepEqual(publicInventory(r).repositories.map(x=>x.id),[1]);
 await assert.rejects(inventory(api,{owners:['example'],maxRepositories:1}));
 await assert.rejects(inventory(api,{owners:['example','EXAMPLE']}));
 await assert.rejects(inventory({pages:async()=>[row(1,'other/a')]},{owners:['example']}));
 await assert.rejects(inventory({pages:async()=>[row(1,'example/a'),row(1,'example/b')]},{owners:['example']}));
});
test('migration detects exact repository references without writes',()=>{
 const mappings=[{from:'old/repo',to:'new/repo',id:42}];
 const r=migrationLinks('https://github.com/old/repo/issues/1 https://github.com/old/repo-other https://raw.githubusercontent.com/old/repo/main/a',mappings);
 assert.equal(r.findings.length,2);
 assert.equal(r.findings[0].replacement,'https://github.com/new/repo');
 assert.equal(r.findings[1].repositoryId,42);
 assert.throws(()=>migrationLinks('x',[...mappings,...mappings]));
 assert.throws(()=>migrationLinks('x',[{from:'old/repo',to:'new/repo',id:0}]));
});
test('cost admission fails closed',()=>{
 assert.equal(admission().allowed,false);
 assert.equal(admission({verified:true,usagePercent:95}).mode,'hold');
 assert.equal(admission({verified:true,usagePercent:10}).allowed,false);
 assert.equal(admission({verified:true,publicStandardRunner:true}).allowed,true);
 assert.equal(admission({verified:true,publicStandardRunner:true,paidService:true}).allowed,false);
});
