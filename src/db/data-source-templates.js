'use strict';

const {randomUUID}=require('node:crypto');

const KEY='rocketbrain.database.dataSourceTemplates.v1';
const MAX=64;
const fields=Object.freeze({
 mysql:['provider','host','port','database','connectionType','jdbcUrl','transport','auth'],
 mariadb:['provider','host','port','database','connectionType','jdbcUrl','transport','auth'],
 postgresql:['host','port','database','connectionType','jdbcUrl','jar'],
 sqlite:['file','connectionType'],
 duckdb:['client','file','connectionType','jdbcUrl'],
 sqlserver:['host','port','database','jar','connectionType'],
 oracle:['host','port','sid','service','jar','connectionType'],
 h2:['host','port','database','file','jar','connectionType','jdbcUrl'],
 'custom-jdbc':['driverId','jdbcUrl']
});
const fail=message=>Object.assign(new Error(message),{code:'ROCKETBRAIN_DATA_SOURCE_TEMPLATE'});
const idPattern=/^[a-f0-9-]{36}$/i;
const hasUrlCredential=value=>/\/\/[^/?#\s]+@/.test(value)||
 /^jdbc:oracle:thin:[^@/\s]+\/[^@/\s]+@/i.test(value)||
 /(?:[?;&#]|^)(?:user(?:name)?|password|passwd|pwd|token|secret|api[_-]?key|access[_-]?key)\s*=/i.test(value);

function templateName(value){
 if(typeof value!=='string'||!value.trim()||value.length>120||/[\x00-\x1f\x7f]/.test(value))
  throw fail('Enter a template name of at most 120 characters.');
 return value.trim();
}
function templateProfile(engine,source){
 if(!Object.hasOwn(fields,engine)||!source||typeof source!=='object'||Array.isArray(source))
  throw fail('Choose a supported data source to save as a template.');
 const profile={};
 for(const key of fields[engine])if(Object.hasOwn(source,key)&&source[key]!==undefined){
  const value=structuredClone(source[key]);
  if(key==='jdbcUrl'){
   if(typeof value!=='string'||value.length>4096||hasUrlCredential(value))
    throw fail('Remove username and password from the JDBC URL before saving a template.');
  }else if(key==='auth'){
   if(value?.kind==='password-free'&&Object.keys(value).length===1)profile.auth={kind:'password-free'};
   continue;
  }else if(key==='transport'){
   if(!value||typeof value!=='object'||Array.isArray(value)||
     !['unix-socket','named-pipe'].includes(value.kind)||
     Object.keys(value).some(part=>!['kind','address'].includes(part))||
     value.address!==undefined&&typeof value.address!=='string')
    throw fail('Review the local socket setting before saving a template.');
  }else if(typeof value!=='string'&&typeof value!=='number')
   throw fail('Review the data source setting before saving a template.');
  profile[key]=value;
 }
 if((engine==='mysql'||engine==='mariadb')&&profile.provider!==undefined&&profile.provider!==engine)
  throw fail('Choose the matching MySQL or MariaDB driver before saving a template.');
 if(engine==='mysql'||engine==='mariadb')profile.provider=engine;
 return profile;
}
function normalizeTemplate(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(key=>!['id','revision','name','engine','profile'].includes(key))||
    !idPattern.test(value.id)||!idPattern.test(value.revision))
  throw fail('The data source template is invalid.');
 return {id:value.id,revision:value.revision,name:templateName(value.name),engine:value.engine,
  profile:templateProfile(value.engine,value.profile)};
}
function createDataSourceTemplates({state,isTrusted=()=>true}){
 if(!state||typeof state.get!=='function'||typeof state.update!=='function')
  throw Error('Global data source template storage is required.');
 let queue=Promise.resolve();
 function list(){
  const persisted=state.get(KEY,[]);
  if(!Array.isArray(persisted))return [];
  return persisted.flatMap(value=>{try{return[normalizeTemplate(value)];}catch{return[];}});
 }
 function assertTrusted(){if(!isTrusted())throw fail('Trust this workspace before changing data source templates.');}
 function serialize(work){
  const action=queue.then(async()=>{
   assertTrusted();
   const rows=list();
   const result=await work(rows);
   await state.update(KEY,rows);
   return result;
  });
  queue=action.catch(()=>{});
  return action;
 }
 return {
  list,
  prepare({name,engine,profile}){
   assertTrusted();
   return normalizeTemplate({id:randomUUID(),revision:randomUUID(),name,engine,profile});
  },
  save({template,expectedRevision=null}){
   return serialize(rows=>{
    const normalized=normalizeTemplate(template);
    const found=rows.findIndex(row=>row.id===normalized.id);
    if(found<0&&expectedRevision!==null||found>=0&&rows[found].revision!==expectedRevision)
     throw fail('The template changed since this dialog opened. Reopen it.');
    if(found<0&&rows.length>=MAX)throw fail('At most 64 data source templates are supported.');
    if(rows.some((row,index)=>index!==found&&row.name.toLocaleLowerCase()===normalized.name.toLocaleLowerCase()))
     throw fail('Choose a distinct template name.');
    normalized.revision=randomUUID();
    if(found<0)rows.push(normalized);else rows[found]=normalized;
    return structuredClone(normalized);
   });
  },
  remove({id,expectedRevision}){
   return serialize(rows=>{
    const found=rows.findIndex(row=>row.id===id&&row.revision===expectedRevision);
    if(found<0)throw fail('The template changed since this dialog opened. Reopen it.');
    rows.splice(found,1);
    return true;
   });
  }
 };
}

module.exports={createDataSourceTemplates,templateProfile,templateName};
