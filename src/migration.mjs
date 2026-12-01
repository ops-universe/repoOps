import {validateRepo} from './core.mjs';
export function migrationLinks(text,mappings){
 if(typeof text!=='string'||Buffer.byteLength(text)>1048576||!Array.isArray(mappings)||mappings.length>500)throw Error('Invalid migration input');
 const map=new Map();
 for(const m of mappings){
  const from=validateRepo(m.from),to=validateRepo(m.to);
  if(!Number.isSafeInteger(m.id)||m.id<1||map.has(from.toLowerCase())||from.toLowerCase()===to.toLowerCase())throw Error('Invalid migration mapping');
  map.set(from.toLowerCase(),{from,to,id:m.id});
 }
 const findings=[];
 const re=/https:\/\/(github\.com|raw\.githubusercontent\.com)\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)(?=\/|[?#\s"'<>\x60)\]]|$)/gi;
 for(const match of text.matchAll(re)){
  const m=map.get((match[2]+'/'+match[3]).toLowerCase());
  if(m)findings.push({offset:match.index,original:match[0],replacement:'https://'+match[1]+'/'+m.to,repositoryId:m.id,kind:'repository-reference'});
 }
 return {schemaVersion:1,findings,limitations:['Mappings are caller-supplied and must be identity-verified before use.','GitHub Pages, anchors and asset availability require separate verification. No files are written.']};
}
