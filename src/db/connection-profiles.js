'use strict';
const {isDeepStrictEqual}=require('node:util');
const path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const {connectionSecurity,bindConnectionResource,identifyConnection,dnsName}=require('./connection-security');
const {openTunnel}=require('./connection-tunnel');
const { agentSelection } = require('./connection-ssh-agent');
const { userAuthModes, hostFingerprint, credentialFor } = require('./connection-ssh-credentials');
const { normalizeLocalTransport, transportKey } = require('./local-transport');
const { parseMysqlJdbcEndpoint } = require('./mysql-jdbc-endpoint');
const { connectionValidationError, driverDetails } = require('./connection-test-diagnostics');
const { normalizeRdsIam, validateRdsIamRoute } = require('./rds-iam');
const { usesAzureMysqlEntra, normalizeAzureMysqlEntra, validateAzureMysqlRoute } = require('./azure-mysql-entra');
const { normalizeWriteProtection } = require('./write-protection');
const { asciiFold } = require('./schema-diff-options');
const { sessionLifecycle } = require('./session-lifecycle');
const { sessionControl, sessionModeChange } = require('./session-control');
const { caFingerprint, expectReviewedTls } = require('./server-tls-trust');
const { readClientPem, readPkcs12Identity, clientPassphrase, readJksTrustStore, jksPassphrase } = require('./client-identity');
const { usesOpenBao, normalizeOpenBao, readOpenBaoPassword } = require('./openbao-credential');
const { createSourceQueue, everySource, sharedAttempt } = require('./source-queue');
const savedFailures=new WeakMap();
/** The key of what changes one data source in the list: it waits for the other changes of the list and for the work of that source, not for what is done with others. */
const theList=Symbol('the list of data sources');
const tlsReviewTtlMs=2*60*1000;
const persistedProfileOnFailure=error=>savedFailures.get(error)||null;
const KEY='rocketbrain.database.profiles.v1',SCOPE='rocketbrain.database.secretScope.v1',MAX=32;
const isPasswordFree=profile=>profile?.auth?.kind==='password-free';
const usesRdsIam=profile=>profile?.auth?.kind==='aws-rds-iam';
const profileRequiresSshCredential = profile => userAuthModes.has(profile?.ssh?.authentication);
const fail=message=>connectionValidationError('ROCKETBRAIN_PROFILE',message),clone=structuredClone;
function exact(value,keys){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key)))throw fail('The connection profile contains unsupported fields. Keep passwords outside the profile.');}
function text(value,label,max,optional=false){if(optional&&(value===undefined||value===''))return'';if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/.test(value))throw fail('Enter a valid '+label+'.');return value.trim();}
function normalizeProfileComment(value){
 if(value===undefined||value==='')return'';
 if(typeof value!=='string'||value.length>1024||/[\x00-\x1f\x7f]/.test(value))
  throw fail('Enter a single-line data source comment of at most 1024 characters.');
 const comment=value.trim();
 if(/(?:password|passwd|pwd|token|secret|api[_-]?key|access[_-]?key)\s*[:=]\s*\S+/i.test(comment)||
    /:\/\/[^\s/@:]+:[^\s/@]+@/.test(comment)||/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(comment))
  throw fail('Do not put credentials in a data source comment.');
 return comment;
}
function normalizeDeclaredServerVersion(value){
 if(value===undefined||value==='')return undefined;
 if(typeof value!=='string'||value.length>19||!/^[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}$/u.test(value))
  throw fail('Enter a DBMS version with one to four dot-separated numbers of up to four digits each.');
 return value;
}
function onlyDeclaredServerVersionChanged(previous,next){
 if(!previous||previous.declaredServerVersion===next.declaredServerVersion)return false;
 const expected={...previous};
 if(next.declaredServerVersion===undefined)delete expected.declaredServerVersion;
 else expected.declaredServerVersion=next.declaredServerVersion;
 return isDeepStrictEqual(expected,next);
}
// What a data source is called and where it stands leads to no other server, so its open consoles go on.
const LABELS=['name','group','color','comment'];
function onlyLabelsChanged(previous,next){
 // The window of the data sources writes the type a source has without one.
 const bare=profile=>Object.fromEntries(Object.entries(profile).filter(([key,value])=>!LABELS.includes(key)&&value!==undefined&&!(key==='connectionType'&&value==='default')));
 return Boolean(previous)&&isDeepStrictEqual(bare(previous),bare(next));
}
function port(value,otherwise){value=value??otherwise;if(!Number.isInteger(value)||value<1||value>65535)throw fail('Ports must be integers from 1 to 65535.');return value;}
function localPath(value,label,optional=true){if(optional&&!value)return'';const result=text(value,label,4096);if(!path.isAbsolute(result)||/^\\\\/.test(result))throw fail('Select a local absolute '+label+' path.');return result;}
function normalizeProfileTls(value, host, allowUnconfigured) {
 if (!value) return {mode:'disabled'};
 exact(value,['mode','serverName','caPath','certPath','keyPath','clientIdentity','pfxPath','serverTrust','trustStorePath']);
 if (!['disabled','verify'].includes(value.mode)) throw fail('Choose disabled or verified TLS.');
 if (value.mode === 'disabled') {
  if (value.clientIdentity !== undefined || value.pfxPath) throw fail('Client identities require verified TLS.');
  if (value.serverTrust !== undefined || value.trustStorePath) throw fail('A JKS server truststore requires verified TLS.');
  return {mode:'disabled'};
 }
 const serverName = value.serverName || (!net.isIP(host) ? host : '');
 if (!dnsName(serverName)) throw fail('Verified TLS needs the certificate DNS name, including for an IP connection.');
 const tls = {
  mode:'verify', serverName, caPath:localPath(value.caPath,'CA certificate'),
  certPath:localPath(value.certPath,'client certificate'), keyPath:localPath(value.keyPath,'client private-key')
 };
 if (value.serverTrust === 'jks') {
  if (tls.caPath) throw fail('Choose either a JKS server truststore or a PEM CA file.');
  tls.serverTrust = 'jks';
  tls.trustStorePath = localPath(value.trustStorePath, 'JKS server truststore', allowUnconfigured);
 } else if (value.serverTrust !== undefined || value.trustStorePath) {
  throw fail('Select the JKS server trust option before choosing a truststore.');
 }
 if (value.clientIdentity === undefined) {
  if (value.pfxPath || Boolean(tls.certPath) !== Boolean(tls.keyPath)) throw fail('Select both the client certificate and private key, or use a PKCS#12 identity.');
 } else if (value.clientIdentity === 'encrypted-pem') {
  if (value.pfxPath || Boolean(tls.certPath) !== Boolean(tls.keyPath) || (!allowUnconfigured && !tls.keyPath)) {
   throw fail('Select both the client certificate and encrypted private key.');
  }
  tls.clientIdentity = 'encrypted-pem';
 } else if (value.clientIdentity === 'pkcs12') {
  if (tls.certPath || tls.keyPath) throw fail('Choose either a PKCS#12 client identity or a client certificate/private-key pair.');
  tls.clientIdentity = 'pkcs12';
  tls.pfxPath = localPath(value.pfxPath,'PKCS#12 identity',allowUnconfigured);
 } else throw fail('Choose a supported client identity.');
 return tls;
}
function profileRequiresClientPassphrase(profile) {
 return profile?.tls?.mode === 'verify' && Boolean(profile.tls.clientIdentity);
}
function profileUsesJksTrust(profile) {
 return profile?.tls?.mode === 'verify' && profile.tls.serverTrust === 'jks';
}
function normalizeProfile(value,{allowUnconfigured=false}={}){
 exact(value,['id','name','group','color','comment','declaredServerVersion','host','port','user','database','tls','ssh','transport','auth','writeProtection','sessionLifecycle','sessionControl','provider','connectionType','jdbcUrl']);
 const id=value.id||crypto.randomUUID();if(!/^[a-f0-9-]{36}$/i.test(id))throw fail('The profile identity is invalid.');
 const transport=normalizeLocalTransport(value.transport,{allowUnconfigured});
 if(value.provider!==undefined&&!['mysql','mariadb'].includes(value.provider))throw fail('Choose MySQL or MariaDB for this data source.');
 const connectionType=value.connectionType??(transport?'unix-socket':'default');
 if(!['default','unix-socket','url-only'].includes(connectionType)||
    (connectionType==='unix-socket')!==Boolean(transport))throw fail('The connection type and transport do not match.');
 if(connectionType==='url-only'){
  const parsed=parseMysqlJdbcEndpoint(value.jdbcUrl,value.provider||'mysql');
  if(parsed.host!==value.host||parsed.port!==(value.port??3306)||parsed.database!==value.database){
   throw fail('The JDBC URL conflicts with its host, port or database fields.');
  }
 }else if(value.jdbcUrl!==undefined)throw fail('Edit the JDBC URL only in URL only mode.');
 let route;
 if(transport){
  if(value.host!==undefined||value.port!==undefined||value.tls&&value.tls.mode!=='disabled'||value.ssh!=null)throw fail('Local transports use OS permissions and cannot be combined with TCP, TLS, or SSH settings.');
  route={transport};
 }else{
  const host=text(value.host,'database host',253);
  if(!dnsName(host)&&!net.isIP(host))throw fail('Use a DNS name or IP address for the database host.');
  route={host,port:port(value.port,3306)};
 }
 const {host}=route;
 const color=value.color||'none';if(!['none','red','orange','yellow','green','blue','purple'].includes(color))throw fail('Choose a supported connection color.');
 const p={id,name:text(value.name,'connection name',120),group:text(value.group,'group',80,true),color,...route,user:text(value.user,'database user',128,allowUnconfigured),database:text(value.database,'database schema',64,true),tls:{mode:'disabled'},ssh:null};
 const comment=normalizeProfileComment(value.comment);
 if(comment)p.comment=comment;
 const declaredServerVersion=normalizeDeclaredServerVersion(value.declaredServerVersion);
 if(declaredServerVersion!==undefined)p.declaredServerVersion=declaredServerVersion;
 if(value.provider!==undefined)p.provider=value.provider;
 if(value.connectionType!==undefined)p.connectionType=connectionType;
 if(connectionType==='url-only')p.jdbcUrl=value.jdbcUrl;
 p.tls=normalizeProfileTls(value.tls,host,allowUnconfigured);
 if (value.ssh) {
  const ssh = value.ssh;
  exact(ssh, ['host','port','user','knownHostsPath','privateKeyPath','agent','authentication','hostFingerprint']);
  const sshHost = text(ssh.host, 'SSH host', 253);
  if (!dnsName(sshHost) && !net.isIP(sshHost)) throw fail('Use a DNS name or IP address for SSH.');
  p.ssh = { host: sshHost, port: port(ssh.port, 22), user: text(ssh.user, 'SSH user', 128) };
  if (ssh.authentication !== undefined) {
   if (!userAuthModes.has(ssh.authentication) || ssh.agent !== undefined || ssh.knownHostsPath ||
       ssh.authentication === 'password' && ssh.privateKeyPath) throw fail('Choose only one SSH authentication method and its matching host verification.');
   p.ssh.authentication = ssh.authentication;
   p.ssh.hostFingerprint = hostFingerprint(ssh.hostFingerprint);
   if (ssh.authentication === 'encrypted-key') p.ssh.privateKeyPath = localPath(ssh.privateKeyPath, 'encrypted SSH key', false);
  } else {
   if (ssh.hostFingerprint !== undefined) throw fail('Select the system OpenSSH known_hosts file for key or agent authentication.');
   p.ssh.knownHostsPath = localPath(ssh.knownHostsPath, 'verified known_hosts', false);
   p.ssh.privateKeyPath = localPath(ssh.privateKeyPath, 'SSH key');
   if (ssh.agent !== undefined) {
    if (p.ssh.privateKeyPath) throw fail('Choose either a selected SSH agent identity or a private-key file.');
    p.ssh.agent = agentSelection(ssh.agent);
   }
  }
 }
 if(isPasswordFree(value)){
  exact(value.auth,['kind']);
  p.auth={kind:'password-free'};
 }else if(usesOpenBao(value)){
  p.auth=normalizeOpenBao(value.auth,{allowUnconfigured});
 }else if(usesAzureMysqlEntra(value)){
  p.auth=normalizeAzureMysqlEntra(value.auth,{allowUnconfigured});
  if(profileUsesJksTrust(p))throw fail('Choose PEM CA roots or default TLS trust for an Azure MySQL Entra profile.');
  validateAzureMysqlRoute(p,p.tls.mode==='verify'?{serverName:p.tls.serverName,cert:p.tls.certPath,key:p.tls.keyPath,pfx:p.tls.clientIdentity}:undefined);
 }else if(value.auth!==undefined){
  p.auth=normalizeRdsIam(value.auth,{allowUnconfigured});
  if (profileUsesJksTrust(p)) throw fail('Choose an AWS PEM CA bundle for an RDS IAM profile.');
  validateRdsIamRoute(p,p.tls.mode==='verify'?{serverName:p.tls.serverName,cert:p.tls.certPath,key:p.tls.keyPath,pfx:p.tls.clientIdentity}:undefined);
  if(!allowUnconfigured&&!p.tls.caPath)throw fail('Select the AWS RDS CA bundle for this IAM profile.');
 }
 const writeProtection=normalizeWriteProtection(value.writeProtection);
 if(writeProtection)p.writeProtection=writeProtection;
 const lifecycle=sessionLifecycle(value.sessionLifecycle);
 if(lifecycle)p.sessionLifecycle=lifecycle;
 if(value.sessionControl!==undefined)p.sessionControl=sessionControl(value.sessionControl);
 return p;
}
function password(value){if(value===undefined)return undefined;if(typeof value!=='string'||Buffer.byteLength(value)>16384||value.includes('\0'))throw fail('Use a database password under 16 KiB.');return value;}
function profileNameKey({ group, name }) {
 return JSON.stringify([group.normalize('NFC').toLowerCase(), name.normalize('NFC').toLowerCase()]);
}
function availableCopyName(profile, used) {
 for (let number = 1; number <= MAX + 1; number++) {
  const suffix = number === 1 ? ' (copy)' : ` (copy ${number})`;
  const stem = profile.name.slice(0,120 - suffix.length).replace(/[\uD800-\uDBFF]$/u,'').trimEnd();
  const name = stem + suffix;
  if (!used.has(profileNameKey({ ...profile, name }))) return name;
 }
 throw fail('Choose a unique profile name.');
}
function sanitized(error){
 const safe=error?.code?.startsWith('ROCKETBRAIN_')?error:fail('The database connection could not be verified. Check the address, credentials, certificates and server availability.');
 if(safe!==error)safe.connectionDiagnostic=driverDetails(error,error?.serverVersion);
 const persisted=savedFailures.get(error);
 if(persisted)savedFailures.set(safe,persisted);
 return safe;
}

// The project's data sources and the global ones have a manager each, and both hand their connections to the same workbench: the one
// whose `connect` they were given. Where it has one active connection, whatever replaces or closes that takes turns there; where it has one for
// each source (`areSeveral`), only what concerns the same source does. `wishes`: the
// connections that were asked for and are not there yet, in the order of asking.
const workbenches=new WeakMap();
function workbenchOf(connect){
 let workbench=workbenches.get(connect);
 if(!workbench){workbench={turns:createSourceQueue(),connecting:new Map(),wishes:new Set()};if(connect)workbenches.set(connect,workbench);}
 return workbench;
}

/** Whether what was typed as the password of one of these two profiles may also go to the other. */
const sameCredentialTarget=(left,right)=>Boolean(right)&&left.user===right.user&&
 left.host===right.host&&left.port===right.port&&
  JSON.stringify(transportKey(left.transport))===JSON.stringify(transportKey(right.transport))&&
  JSON.stringify(left.ssh)===JSON.stringify(right.ssh)&&
  JSON.stringify(left.tls)===JSON.stringify(right.tls)&&
  JSON.stringify(left.auth)===JSON.stringify(right.auth);

/** `isConnected(id)` tells whether a data source has a connection, `disconnect(id)` closes it. `areSeveral`: a connection leaves those of the other data sources as they are. */
function createConnectionProfiles({state,secrets,connect,disconnect,getActiveProfile=()=>null,isConnected=id=>getActiveProfile()?.id===id,areSeveral=false,isTrusted,createService,createTunnel=openTunnel,network,approveServer=async()=>true,
 openProfileConsole,hasProfileConsole=()=>false,nameProfileConsoles,applySessionMode,getJavaHome=()=>undefined,sessionId,hasSourceOptions=()=>false}={}){
 const events=new EventEmitter(),records=new Map(),operations=new Set(),controllers=new Set(),tlsReviews=new Map(),queue=createSourceQueue(),openings=new Map(),workbench=workbenchOf(connect);let disposed=false,revision=0;const secretScope=state.get(SCOPE)||crypto.randomUUID();
 // These credentials belong to the extension host process. They never enter workspace state.
 const sessionPasswords=new Map(),runPasswords=new Map();
 const policies=new Set(['never','forSession','untilRestart','forever']);
 const storedPolicy=saved=>policies.has(saved.passwordPolicy)?saved.passwordPolicy:saved.rememberPassword===true?'forever':'never';
 for(const saved of state.get(KEY,[])){try{if(records.size>=MAX)break;const p=normalizeProfile(saved.profile,{allowUnconfigured:true});if(records.has(p.id))continue;const passwordPolicy=!p.auth?storedPolicy(saved):'never';records.set(p.id,{profile:p,revision:Number.isInteger(saved.revision)?saved.revision:1,passwordPolicy,rememberPassword:passwordPolicy==='forever',verifiedAt:typeof saved.verifiedAt==='string'?saved.verifiedAt:null,observed:saved.observed||null});}catch{}}
 const trusted=()=>{if(disposed)throw fail('Database connection management is closed.');if(!isTrusted())throw fail('Trust this workspace before using saved database connections.');};
 // What an operation started from: the revisions of its own sources, or that of the whole list. What happens to another source is not its concern.
 const ticketOf=key=>key===everySource?revision:[key].flat().map(id=>[id,records.get(id)?.revision]);
 const isCurrent=ticket=>Array.isArray(ticket)?ticket.every(([id,known])=>records.get(id)?.revision===known):ticket===revision;
 const guard=ticket=>{trusted();if(!isCurrent(ticket))throw fail('Connection profiles changed. Reopen the connection editor.');};
 const secretKey=id=>'rocketbrain.database.'+secretScope+'.'+id;
 const runKey=id=>'rocketbrain.database.run.'+secretScope+'.'+id;
 const appSession=typeof sessionId==='string'&&sessionId.length>0?sessionId:null;
 async function readRunPassword(id){
  if(runPasswords.has(id))return runPasswords.get(id);
  if(!appSession||!secrets?.get||!secrets?.delete)return undefined;
  const raw=await secrets.get(runKey(id));
  if(raw===undefined)return undefined;
  let envelope;try{envelope=JSON.parse(raw);}catch{}
  if(envelope?.sessionId===appSession&&typeof envelope.password==='string'){
   runPasswords.set(id,envelope.password);return envelope.password;
  }
  await secrets.delete(runKey(id));
  return undefined;
 }
 // Opening a new editor run also removes stale run credentials that are never connected.
 const runReady=Promise.allSettled([...records.values()].filter(record=>record.passwordPolicy==='untilRestart')
  .map(record=>readRunPassword(record.profile.id)));
 const dto=record=>({id:record.profile.id,profile:clone(record.profile),revision:record.revision,passwordPolicy:record.passwordPolicy||'never',hasSavedPassword:record.rememberPassword,hasAvailablePassword:record.rememberPassword||sessionPasswords.has(record.profile.id)||runPasswords.has(record.profile.id),verifiedAt:record.verifiedAt,observed:record.observed?clone(record.observed):null});
 const list=()=>[...records.values()].sort((a,b)=>a.profile.group.localeCompare(b.profile.group)||a.profile.name.localeCompare(b.profile.name)).map(dto);
 const usedNames=()=>new Set([...records.values()].map(record => profileNameKey(record.profile)));
 function requireClosedProfileConsoles(id) {
  if(hasProfileConsole(id))throw fail('Close this profile’s dedicated SQL sessions before editing or removing it. '+
   'In Database Explorer, right-click the data source and choose Deactivate Data Source; or close its sessions in Services. '+
   'Closing an SQL editor tab keeps its server session open.');
 }
 /** Runs `fn` once the data source `key` is free (an array for several, `everySource` for what changes the list): two sources do not wait for each other. */
 async function run(key,fn){
  trusted();
  if(key===everySource)workbench.connecting.clear();
  const operation=queue.run(key,async()=>{
   const controller=new AbortController();controllers.add(controller);
   try{await runReady;trusted();return await fn(ticketOf(key),controller.signal);}
   catch(error){throw sanitized(error);}
   finally{controllers.delete(controller);events.emit('change');}
  });
  operations.add(operation);
  try{return await operation;}finally{operations.delete(operation);}
 }
 /** Runs `work(wish)`, which connects the data source `id` if nobody withdraws the wish before its turn. */
 async function wishFor(id,work){
  const wish={id};workbench.wishes.add(wish);
  try{return await work(wish);}finally{workbench.wishes.delete(wish);}
 }
 const assertWished=wish=>{if(wish.withdrawn)throw Object.assign(fail(wish.withdrawn),{code:'ROCKETBRAIN_CANCELLED',...wish.isOvertaken&&{isOvertaken:true}});};
 /** The connections of a data source that are not there yet, or those of all without an `id`, are not wanted any more. Who asks from now on gets a new one. */
 function withdraw(id){
  if(id===undefined)workbench.connecting.clear();
  for(const [name,{request}] of workbench.connecting)if(request.id===id)workbench.connecting.delete(name);
  for(const wish of workbench.wishes)if(id===undefined||wish.id===id)Object.assign(wish,{isOvertaken:false,withdrawn:'This data source was disconnected before its connection was ready.'});
 }
 /** Makes a prepared connection the active one of the workbench, once no other is being opened there. Answers the source that was active before. */
 const activate=(config,check,wish)=>workbench.turns.run(areSeveral?wish.id:everySource,async()=>{
  check();assertWished(wish);
  const previousId=getActiveProfile()?.id;
  await connect(config);
  // The one that was asked for last stays: one from before that is still being prepared, behind a slow tunnel for example, would take its place later.
  if(!areSeveral)for(const earlier of workbench.wishes){if(earlier===wish)break;if(!earlier.withdrawn)Object.assign(earlier,{isOvertaken:true,withdrawn:'This data source was not connected: another one that was asked for later is connected already.'});}
  return previousId;
 });
 /**
  * Forgets the password a session had for a data source, if that has neither a connection nor a console. A console that was asked for before
  * and waits for its turn still needs it, so this waits as well. Whether the password is gone at once.
  */
 function forget(id){
  const clear=()=>{
   if(isConnected(id)||hasProfileConsole(id)||!sessionPasswords.delete(id))return false;
   events.emit('change');return true;
  };
  if(queue.isFree(id))return clear();
  void queue.run(id,clear);return false;
 }
 function forgetReplaced(previousId,id){if(previousId&&previousId!==id)forget(previousId);}
 async function credentials(profile,value,{openBaoToken,signal}={}){
  if(usesOpenBao(profile)){
   if(!profile.auth.origin)throw fail('Configure the local OpenBao credential reference in the profile editor.');
   if(value!==undefined&&value!=='')throw fail('This profile reads its password from OpenBao.');
   const resolved=await readOpenBaoPassword(profile.auth,openBaoToken,signal);
   trusted();
   if(signal?.aborted)throw fail('The OpenBao credential read was cancelled.');
   return resolved;
  }
  if(openBaoToken!==undefined)throw fail('Use an OpenBao token only for an OpenBao profile.');
  if(isPasswordFree(profile)){
   if(value!==undefined&&value!=='')throw fail('This profile is set to connect without a database password.');
   return'';
  }
  if(usesRdsIam(profile)){
   if(value!==undefined&&value!=='')throw fail('An RDS IAM profile uses AWS credentials from the selected source.');
   return'';
  }
  if(usesAzureMysqlEntra(profile)){
   if(value!==undefined&&value!=='')throw fail('This profile uses the reviewed Microsoft Entra account without a database password.');
   return'';
  }
  const explicit=password(value);
  if(explicit!==undefined)return explicit;
  const record=records.get(profile.id),saved=record?.profile;
  if(isPasswordFree(saved)||saved&&!sameCredentialTarget(profile,saved))return'';
  if(record?.passwordPolicy==='forSession'&&sessionPasswords.has(profile.id))return sessionPasswords.get(profile.id);
  if(record?.passwordPolicy==='untilRestart'){
   const runPassword=await readRunPassword(profile.id);
   if(runPassword!==undefined)return runPassword;
  }
  if(record?.passwordPolicy==='forSession'||record?.passwordPolicy==='untilRestart')
   throw fail('Enter the database password for this connection.');
  if(record?.passwordPolicy!=='forever')return'';
  const stored=await secrets.get(secretKey(profile.id));
  if(record?.rememberPassword&&stored===undefined)throw fail('The saved database password is unavailable. Enter it again or change the authentication mode.');
  return stored??'';
 }
 async function prepare(profile,pass,signal,{forceReadOnly=false,clientIdentityPassphrase,trustStorePassphrase,sshCredential,expectedAgentFingerprint}={}){
  if(!profile.user)throw fail('Enter the database user in this imported data source before connecting.');
  const credential = credentialFor(profile.ssh?.authentication, sshCredential);
  if(profile.transport&&!profile.transport.address)throw fail('Edit this profile and enter the local socket path or pipe name before connecting.');
  if(usesRdsIam(profile)&&(!profile.auth.source||!profile.tls.caPath))throw fail('Select the local AWS credential source and RDS CA bundle before connecting.');
  if(usesAzureMysqlEntra(profile)&&!profile.auth.account)throw fail('Select and review the local Azure CLI account in the connection editor.');
  const route=profile.transport?{transport:profile.transport}:{host:profile.host,port:profile.port};
  // What the page SSH/SSL says (source-network.js). It stands for the SSH and TLS settings that the profile has from an older form.
  const own=profile.transport?undefined:network?.mysql(profile.id,route),hasOwnTls=Boolean(own?.tls.mode)&&own.tls.mode!=='off';
  if(own&&(profile.auth&&!isPasswordFree(profile)&&!usesOpenBao(profile)))throw fail('This sign-in works only with the SSH and SSL settings it was made with. Clear Use SSH tunnel and Use SSL on the SSH/SSL page.');
  if(!profile.transport&&!await approveServer(profile))throw fail('The connection to the database server was not allowed. Change its settings on the SSH/SSL page.');
  trusted();
  const config={...route,user:profile.user,database:profile.database,password:pass,readOnly:true,
   ...(profile.auth&&!usesOpenBao(profile)?{auth:profile.auth}:{}),...(profile.writeProtection?{writeProtection:profile.writeProtection}:{}),
   // Once the options of a source are saved (source-options.js), they stand for these settings.
   ...(profile.sessionLifecycle && !hasSourceOptions(profile.id) && {sessionLifecycle:profile.sessionLifecycle}),
   ...(profile.sessionControl && {sessionControl:profile.sessionControl})};
  if(forceReadOnly)config.writeProtection={...config.writeProtection,connectionReadOnly:true};
  if (profileUsesJksTrust(profile) && !profile.tls.trustStorePath) {
   throw fail('Select a local JKS server truststore in the profile editor before connecting.');
  }
  const unlockTrust = jksPassphrase(trustStorePassphrase, profileUsesJksTrust(profile));
  const unlock = clientPassphrase(clientIdentityPassphrase,profileRequiresClientPassphrase(profile));
  if (hasOwnTls) {
   const { mode, ca, cert, key, serverName } = own.tls;
   config.ssl = { rejectUnauthorized:true, verifyIdentity:true, ...(mode !== 'verify-full' ? { verification:mode === 'verify-ca' ? 'authority' : 'none' } : serverName && { serverName }) };
   if (ca && mode !== 'require') config.ssl.ca = await readClientPem(ca);
   if (cert && key) {
    config.ssl.cert = await readClientPem(cert);
    config.ssl.key = await readClientPem(key);
    const secret = await own.keyPassword();
    if (secret) config.ssl.passphrase = secret;
   }
   connectionSecurity(config);
  } else if (profile.tls.mode === 'verify') {
   const { serverName, caPath, certPath, keyPath, clientIdentity, pfxPath } = profile.tls;
   config.ssl = { rejectUnauthorized:true, verifyIdentity:true, serverName };
   if (profileUsesJksTrust(profile)) {
    config.ssl.ca = await readJksTrustStore(profile.tls.trustStorePath, unlockTrust, getJavaHome(), signal);
   } else if (caPath) config.ssl.ca = await readClientPem(caPath);
   if (clientIdentity === 'pkcs12') {
    if (!pfxPath) throw fail('Select a local PKCS#12 client identity in the profile editor before connecting.');
    Object.assign(config.ssl, await readPkcs12Identity(pfxPath,unlock,getJavaHome(),signal));
   } else if (certPath && keyPath) {
    config.ssl.cert = await readClientPem(certPath);
    config.ssl.key = await readClientPem(keyPath);
    if (unlock) config.ssl.passphrase = unlock;
   } else if (clientIdentity) throw fail('Select the client certificate and encrypted private key in the profile editor before connecting.');
   connectionSecurity(config);
  }
  const observedRoute=profile.transport?{transport:{kind:profile.transport.kind}}:route;
  const info={id:profile.id,name:profile.name,group:profile.group,color:profile.color,...observedRoute,database:profile.database,tls:hasOwnTls||profile.tls.mode==='verify',ssh:Boolean(profile.ssh||own?.isTunnel),
   ...(profile.auth?{authentication:profile.auth.kind}:{}),
   ...(profile.writeProtection?{writeProtection:profile.writeProtection}:{}),
   connectionKey:require('./result-layouts').tableLayoutConnectionKey(config,profile),server:require('./source-contents').targetOf(profile)};
  if(own?.isTunnel){const leave=await own.hold({signal});return{isRouted:true,hasTls:hasOwnTls,config:bindConnectionResource(config,{open:own.open,endpoint:own.endpoint,dispose:leave,profile:info}),dispose:leave};}
  let tunnel;if(profile.ssh){tunnel=await createTunnel(profile.ssh,{host:profile.host,port:profile.port},{cancellation:signal,expectedAgentFingerprint,...(credential!==undefined&&{credential}),onExit:()=>events.emit('change')});return{config:bindConnectionResource(config,{endpoint:tunnel.endpoint,dispose:tunnel.dispose,profile:info}),dispose:tunnel.dispose,agentFingerprint:tunnel.agentFingerprint};}
  return{hasTls:hasOwnTls,config:identifyConnection(config,info),dispose:async()=>{}};
 }
 function savedAgentFingerprint(record) {
  if (!record.profile.ssh?.agent) return undefined;
  const fingerprint = record.observed?.sshAgentFingerprint;
  if (typeof fingerprint !== 'string' || !/^SHA256:[A-Za-z0-9+/]{43}$/u.test(fingerprint)) {
   throw fail('Verify and save the selected SSH agent identity first.');
  }
  return fingerprint;
 }
 async function verify(profile,pass,signal,{schemas=false,clientIdentityPassphrase,trustStorePassphrase,sshCredential,expectedAgentFingerprint}={}){let prepared,service;try{prepared=await prepare(profile,pass,signal,{clientIdentityPassphrase,trustStorePassphrase,sshCredential,expectedAgentFingerprint});service=createService(prepared.config);const metadata=await service.metadata();const info=await service._metadataQuery('SELECT VERSION(), DATABASE(), CURRENT_USER()');const tls=await service._metadataQuery("SHOW SESSION STATUS LIKE 'Ssl_cipher'");const cipher=String(tls.rows[0]?.[1]||'');const isEncrypted=prepared.hasTls||profile.tls.mode==='verify';if(isEncrypted&&!cipher)throw fail('The server did not confirm an encrypted TLS session.');const tlsPeer=profile.tls.mode==='verify'?service.serverTlsEvidence?.():null;const result={connected:true,...(tlsPeer&&{tlsPeer}),database:metadata.database,serverVersion:String(info.rows[0]?.[0]||''),currentUser:String(info.rows[0]?.[2]||''),tables:metadata.tables.length,views:metadata.views.length,tls:isEncrypted,cipher:cipher||null,ssh:Boolean(profile.ssh||prepared.isRouted),...(profileUsesJksTrust(profile)&&{serverTrust:"jks"}),...(prepared.agentFingerprint&&{sshAgentFingerprint:prepared.agentFingerprint}),...(profile.transport&&{transport:{kind:profile.transport.kind}})};if(schemas){const available=await service._metadataQuery('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA ORDER BY SCHEMA_NAME LIMIT 200');result.schemas=available.rows.map(row=>String(row[0]));}return result;}finally{try{await service?.dispose();}finally{await prepared?.dispose();}}}
 async function persist(next,credentialChanges=[],runCredentialChanges=[]){await state.update(SCOPE,secretScope);const before=[];try{for(const change of [...credentialChanges.map(change=>({...change,key:secretKey(change.id)})),...runCredentialChanges.map(change=>({...change,key:runKey(change.id)}))]){const key=change.key,old=await secrets.get(key);before.push({key,old});if(change.value===undefined)await secrets.delete(key);else await secrets.store(key,change.value);}await state.update(KEY,[...next.values()].map(value=>clone(value)));}catch(error){for(const saved of before.reverse())try{if(saved.old===undefined)await secrets.delete(saved.key);else await secrets.store(saved.key,saved.old);}catch{}throw fail('The profile or credential could not be saved. Previous profile metadata is retained.');}records.clear();for(const [id,value]of next)records.set(id,value);revision++;events.emit('change');}
 function decodeProfiles(input) {
  exact(input,['format','version','credentialsIncluded','profiles']);
  if(input.format!=='RocketbrainConnectionProfiles'||![1,2,3,4,5,6,7,8,9,10,11].includes(input.version)||input.credentialsIncluded!==false||
     !Array.isArray(input.profiles)||input.profiles.length>MAX||Buffer.byteLength(JSON.stringify(input))>256*1024) {
   throw fail('Use a credential-free profile export of at most 32 profiles and 256 KiB.');
  }
  return input.profiles.map(value=>{
   if(value?.writeProtection!==undefined&&input.version<4)throw fail('Write protection requires the current profile export format.');
   if(value?.sessionLifecycle!==undefined&&input.version<5)throw fail('Session lifecycle settings require profile format 5.');
   if(value?.sessionControl!==undefined&&input.version<11)throw fail('Session control requires profile format 11.');
   if(value?.tls?.clientIdentity!==undefined&&(input.version<6||value.tls.caPath||value.tls.certPath||value.tls.keyPath||value.tls.pfxPath))throw fail('Client identity exports require format 6 and local paths must be selected after import.');
   if (value?.tls?.serverTrust !== undefined && (input.version < 7 ||
       ['caPath','trustStorePath','certPath','keyPath','pfxPath'].some(field => Object.hasOwn(value.tls, field)))) {
    throw fail('JKS truststore exports require format 7. Select local files after import.');
   }
   if(value?.ssh)throw fail('Re-enter the SSH authentication and host verification details locally before importing an SSH profile.');
   if(value?.transport&&(input.version===1||Object.hasOwn(value.transport,'address')))throw fail('Re-enter local socket paths and pipe names in the connection editor after importing.');
   if(usesAzureMysqlEntra(value)){
    if(input.version<10)throw fail('Azure MySQL Entra profiles require profile export format 10.');
    exact(value.auth,['kind']);
    if(value.tls?.caPath||value.tls?.certPath||value.tls?.keyPath||value.tls?.pfxPath)throw fail('Select Azure MySQL CA roots locally after importing.');
   }else if(usesOpenBao(value)){
    if(input.version<9)throw fail('OpenBao profiles require profile export format 9.');
    exact(value.auth,['kind']);
   }else if(isPasswordFree(value)){
    if(input.version<8)throw fail('Password-free profiles require profile export format 8.');
    exact(value.auth,['kind']);
   }else if(value?.auth){
    if(input.version<3)throw fail('RDS IAM profiles require the current export format.');
    exact(value.auth,['kind','region']);
    if(value.tls?.caPath||value.tls?.certPath||value.tls?.keyPath||value.tls?.pfxPath)throw fail('Select the RDS CA bundle locally after importing an IAM profile.');
   }
   return normalizeProfile({...value,id:crypto.randomUUID()},{allowUnconfigured:true});
  });
 }
 const profileDigest = input => crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
 const api={
  list,
  async availablePassword(id){
   trusted();await runReady;
   const record=records.get(id);if(!record)return false;
   if(record.passwordPolicy==='forever')return record.rememberPassword;
   if(record.passwordPolicy==='forSession')return sessionPasswords.has(id);
   if(record.passwordPolicy==='untilRestart')return (await readRunPassword(id))!==undefined;
   return false;
  },
  reviewTlsTrust(request) {
   const input=clone(request);
   return run(input.id,async(ticket,signal)=>{
    const record=records.get(input.id);
    if(!record||record.revision!==input.revision||record.profile.tls.mode!=='verify')throw fail('Choose the current saved profile with verified TLS enabled.');
    const pass=await credentials(record.profile,input.password,{openBaoToken:input.openBaoToken,signal});
    const observed=await verify(record.profile,pass,signal,{clientIdentityPassphrase:input.clientIdentityPassphrase,
     trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});
    guard(ticket);
    if(!observed.tlsPeer)throw fail('The verified connection did not expose a complete server TLS identity.');
    const previous=record.observed?.tlsPeer||null;
    const fields={leafSha256:'Server certificate',issuerSha256:'Issuing certificate',caMaterialSha256:'Loaded CA material',
     notBefore:'Valid from',notAfter:'Expires at',protocol:'TLS protocol'};
    const changes=previous?Object.entries(fields).filter(([key])=>previous[key]!==observed.tlsPeer[key]).map(([,label])=>label):[];
    const now=Date.now(),reviewId=crypto.randomUUID(),expiresAt=now+tlsReviewTtlMs;
    for(const [id,review] of tlsReviews)if(review.expiresAt<=now||review.id===input.id)tlsReviews.delete(id);
    while(tlsReviews.size>=8)tlsReviews.delete(tlsReviews.keys().next().value);
    tlsReviews.set(reviewId,{id:input.id,revision:record.revision,observed,expiresAt});
    return {id:input.id,reviewId,expiresAt,profile:record.profile.name,previous:clone(previous),current:clone(observed.tlsPeer),changes,
     hasBaseline:Boolean(previous)};
   });
  },
  reconnectReviewedTlsTrust(request) {
   const input=clone(request);
   // It also writes what the server showed into the list.
   return wishFor(input.id,wish=>run(everySource,async(ticket,signal)=>{
    if(input.approved!==true)throw fail('Approve the reviewed TLS identity before reconnecting.');
    const review=tlsReviews.get(input.reviewId);
    if(!review||review.id!==input.id)throw fail('Prepare a new TLS trust review.');
    tlsReviews.delete(input.reviewId);
    const record=records.get(input.id);
    if(!record||record.revision!==review.revision||review.expiresAt<=Date.now())throw fail('The TLS trust review changed or expired. Review the profile again.');
    const pass=await credentials(record.profile,input.password,{openBaoToken:input.openBaoToken,signal});
    const current=()=>{guard(ticket);if(review.expiresAt<=Date.now())throw fail('The TLS trust review expired. Review the profile again.');};
    let prepared,transferred=false;
    try{
     prepared=await prepare(record.profile,pass,signal,{clientIdentityPassphrase:input.clientIdentityPassphrase,
      trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});
     current();
     if(caFingerprint(prepared.config.ssl)!==review.observed.tlsPeer.caMaterialSha256)throw fail('The selected CA material changed after review. Review it again.');
     expectReviewedTls(prepared.config,review.observed.tlsPeer);
     await activate(prepared.config,current,wish);
     transferred=true;
     guard(ticket);
     const next=new Map(records);
     next.set(input.id,{...record,revision:record.revision+1,verifiedAt:new Date().toISOString(),observed:review.observed});
     try{await persist(next);}catch{return {connected:true,observationSaved:false};}
     return {connected:true,observationSaved:true};
    }finally{if(!transferred)await prepared?.dispose();}
   }));
  },
  onDidChange(listener){events.on('change',listener);return{dispose(){events.off('change',listener);}};},
  test(request){const input=clone(request);return run(input.profile?.id,async(ticket,signal)=>{const p=normalizeProfile(input.profile),pass=await credentials(p,input.password,{openBaoToken:input.openBaoToken,signal}),result=await verify(p,pass,signal,{schemas:true,clientIdentityPassphrase:input.clientIdentityPassphrase,trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential});guard(ticket);return result;});},
  save(request){const input=clone(request);workbench.connecting.clear();const work=wish=>run([theList,input.profile?.id],async(ticket,signal)=>{const p=normalizeProfile(input.profile,{allowUnconfigured:input.declaredVersionOnly===true}),previous=records.get(p.id);
  if(input.declaredVersionOnly===true){
   exact(input,['profile','expectedRevision','declaredVersionOnly']);
   if(!previous||input.expectedRevision!==previous.revision)throw fail('This profile edit is stale. Reopen it.');
   if(!onlyDeclaredServerVersionChanged(previous.profile,p))throw fail('Only the declared DBMS version can be changed in this operation.');
   guard(ticket);
   const record={...previous,profile:p,revision:previous.revision+1};
   await persist(new Map(records).set(p.id,record));
   return dto(record);
  }
  const changingMode=Boolean(previous&&previous.profile.sessionControl!==p.sessionControl);
  const live=Boolean(previous&&(isConnected(p.id)||hasProfileConsole(p.id)));
  if(changingMode&&live){
   const before={...previous.profile},after={...p};delete before.sessionControl;delete after.sessionControl;
   if(JSON.stringify(before)!==JSON.stringify(after))throw fail('Disconnect this profile before changing other settings with session control.');
   if(!['keep','disconnect'].includes(input.sessionModeApply))throw fail('Choose whether to keep or disconnect the current sessions.');
   sessionModeChange(previous.profile.sessionControl,p.sessionControl,input.sessionModeApply);
   if(typeof applySessionMode!=='function')throw fail('Session mode changes are unavailable while this data source is connected.');
  }
  if(previous&&input.expectedRevision!==previous.revision)throw fail('This profile edit is stale. Reopen it.');if(previous&&isConnected(p.id)&&(JSON.stringify(previous.profile.writeProtection)!==JSON.stringify(p.writeProtection)||JSON.stringify(previous.profile.sessionLifecycle)!==JSON.stringify(p.sessionLifecycle)))throw fail('Disconnect this profile before changing its write protection or session lifecycle.');if(!previous&&records.size>=MAX)throw fail('At most 32 connection profiles are supported.');const remember=input.rememberPassword===true;if(input.rememberPassword!==undefined&&typeof input.rememberPassword!=='boolean')throw fail('Choose whether to remember this password.');const policy=input.passwordPolicy===undefined?(remember?'forever':'never'):input.passwordPolicy;if(!policies.has(policy)||input.rememberPassword!==undefined&&remember!==(policy==='forever'))throw fail('Choose a supported password storage period.');if(policy!=='never'&&isPasswordFree(p))throw fail('Password-free profiles cannot save a database password.');if(policy!=='never'&&usesRdsIam(p))throw fail('RDS IAM profiles use temporary tokens without saving a database password.');if(policy!=='never'&&usesAzureMysqlEntra(p))throw fail('Microsoft Entra profiles use temporary tokens without saving a database password.');if(usesOpenBao(p)&&(policy!=='never'||input.verify===false))throw fail('Verify the OpenBao profile without saving the resolved password.');if(policy==='untilRestart'&&(!appSession||!secrets?.get||!secrets?.store||!secrets?.delete))throw fail('Until restart password storage is unavailable in this editor session.');if(policy!=='never'&&input.password===undefined&&(!sameCredentialTarget(p,previous?.profile)||!previous?.rememberPassword&&!sessionPasswords.has(p.id)&&!runPasswords.has(p.id)))throw fail('Enter a database password for the selected storage period.');const pass=await credentials(p,input.password,{openBaoToken:input.openBaoToken,signal});if(p.comment&&pass&&pass.length>=6&&p.comment.includes(pass))throw fail('Do not put credentials in a data source comment.');let observed=null;if(input.verify!==false)observed=await verify(p,pass,signal,{clientIdentityPassphrase:input.clientIdentityPassphrase,trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential});else if(profileUsesJksTrust(p))throw fail('Verify the selected JKS truststore before saving.');else if(p.ssh?.agent)throw fail('Verify the selected SSH agent identity before saving.');else if(profileRequiresSshCredential(p))throw fail('Verify the selected SSH authentication and pinned host key before saving.');else if(remember)throw fail('Verify the connection before saving credentials.');guard(ticket);
  let modeApplyResult;
  if(changingMode&&live){
   modeApplyResult=await workbench.turns.run(everySource,()=>applySessionMode(p.id,p.sessionControl,input.sessionModeApply));
   guard(ticket);
  }
  const next=new Map(records),record={profile:p,revision:(previous?.revision||0)+1,passwordPolicy:policy,rememberPassword:remember,verifiedAt:observed?new Date().toISOString():null,observed};next.set(p.id,record);try{await persist(next,[{id:p.id,value:remember?pass:undefined}],[{id:p.id,value:policy==='untilRestart'?JSON.stringify({sessionId:appSession,password:pass}):undefined}]);}catch(error){if(modeApplyResult?.state==='disconnected')error.message+=' Database sessions were disconnected before the profile save failed.';throw error;}if(previous&&previous.profile.name!==p.name)nameProfileConsoles?.(p.id,p.name);sessionPasswords.delete(p.id);runPasswords.delete(p.id);if(policy==='forSession')sessionPasswords.set(p.id,pass);if(policy==='untilRestart')runPasswords.set(p.id,pass);if(input.connectAfterSave===true){try{trusted();let prepared,transferred=false;try{prepared=await prepare(p,pass,signal,{clientIdentityPassphrase:input.clientIdentityPassphrase,trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});const previousId=await activate(prepared.config,trusted,wish);transferred=true;trusted();forgetReplaced(previousId,p.id);}finally{if(!transferred)await prepared?.dispose();}return{...dto(record),connected:true};}catch(error){const failure=error instanceof Error?error:fail('Connection setup did not finish.');savedFailures.set(failure,Object.freeze({id:p.id,revision:record.revision}));throw failure;}}return dto(record);});return input.connectAfterSave===true?wishFor(input.profile?.id,work):work();},
  withdraw,
  connect(request){const input=clone(request);return sharedAttempt(workbench.connecting,areSeveral?input.id:'active',input,()=>wishFor(input.id,wish=>run(input.id,async(ticket,signal)=>{assertWished(wish);const record=records.get(input.id);if(!record)throw fail('Choose a saved connection.');const effective=clone(record.profile);if(input.database!==undefined)effective.database=text(input.database,'schema',64);const pass=await credentials(effective,input.password,{openBaoToken:input.openBaoToken,signal});let prepared,transferred=false;try{prepared=await prepare(effective,pass,signal,{clientIdentityPassphrase:input.clientIdentityPassphrase,trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});const previousId=await activate(prepared.config,()=>guard(ticket),wish);transferred=true;guard(ticket);forgetReplaced(previousId,record.profile.id);if(record.passwordPolicy==='forSession')sessionPasswords.set(record.profile.id,pass);if(record.passwordPolicy==='untilRestart'){await secrets.store(runKey(record.profile.id),JSON.stringify({sessionId:appSession,password:pass}));runPasswords.set(record.profile.id,pass);}return{connected:true,profile:clone(effective),credentialSaved:record.rememberPassword};}finally{if(!transferred)await prepared?.dispose();}})));},
  openDedicatedConsole(request) {
   const input = clone(request), open = () => run(input.id, async (ticket, signal) => {
    if (!openProfileConsole) throw fail('Dedicated profile consoles are unavailable.');
    const record = records.get(input.id);
    if (!record || input.revision !== record.revision) throw fail('The saved profile changed. Choose it again.');
    const pass = await credentials(record.profile, input.password, {openBaoToken:input.openBaoToken,signal});
    const prepared = await prepare(record.profile, pass, signal, {clientIdentityPassphrase:input.clientIdentityPassphrase,trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});
    let transferred = false;
    try {
     // Consoles open side by side, but not while the active connection of the workbench is being replaced.
     const opened = await workbench.turns.run(input.id, () => {
      guard(ticket);
      return openProfileConsole(prepared.config,
       { fileUri: input.fileUri, right: input.right === true, preview: input.preview === true, shown: input.shown === true });
     });
     transferred = true;
     guard(ticket);
      if (record.passwordPolicy === 'forSession') sessionPasswords.set(record.profile.id, pass);
      if (record.passwordPolicy === 'untilRestart') {
       await secrets.store(runKey(record.profile.id), JSON.stringify({sessionId:appSession,password:pass}));
       runPasswords.set(record.profile.id, pass);
      }
     return opened;
    } finally { if (!transferred) await prepared.dispose(); }
   });
   // A file has one session. A statement that runs while its console is still being opened goes on with that one.
   return input.fileUri === undefined ? open() : sharedAttempt(openings, input.fileUri, input, open);
  },
  captureSchemaComparisonOrigin(request) {
   const input=clone(request);
   return run(input.id,async(ticket,signal)=>{
    exact(input,['id','revision','includeStoredObjects','password','openBaoToken','clientIdentityPassphrase','trustStorePassphrase','sshCredential']);
    const {includeStoredObjects=false}=input;
    if(typeof includeStoredObjects!=='boolean')throw fail('Choose whether to inspect stored schema definitions.');
    const record=records.get(input.id);
    if(!record||input.revision!==record.revision)throw fail('The saved origin profile changed. Choose it again.');
    const {profile}=record;
    const pass=await credentials(profile,input.password,{openBaoToken:input.openBaoToken,signal});
    guard(ticket);
    const prepared=await prepare(profile,pass,signal,{forceReadOnly:true,clientIdentityPassphrase:input.clientIdentityPassphrase,
     trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});
    let service,snapshot;
    try{
     guard(ticket);
     service=createService(prepared.config);
     snapshot=await require('./schema-diff').captureSchema({_metadataQuery:async(sql,values)=>{
      guard(ticket);
      const result=await service._metadataQuery(sql,values);
      guard(ticket);
      return result;
     }},{includeStoredObjects});
     const sameSchema=snapshot.database===profile.database||!snapshot.server.tableNameCaseSensitive&&
      asciiFold(snapshot.database)===asciiFold(profile.database);
     if(!sameSchema)throw fail('The origin connection opened a different schema. Review the saved profile.');
    }finally{
     try{await service?.dispose();}
     finally{await prepared.dispose();}
    }
    guard(ticket);
    return {snapshot,name:profile.name};
   });
  },
  duplicate(request) {
   const input=clone(request);
   return run(everySource,async ticket=>{
    const source=records.get(input.id);
    if(!source||input.revision!==source.revision)throw fail('The saved profile changed. Choose it again.');
    if(records.size>=MAX)throw fail('At most 32 connection profiles are supported.');
    const profile=input.profile===undefined
     ?{...clone(source.profile),id:crypto.randomUUID(),name:availableCopyName(source.profile,usedNames())}
     :normalizeProfile(input.profile);
    if(profile.id===source.profile.id||records.has(profile.id))
     throw fail('Choose a new identity for the duplicated data source.');
    if(source.passwordPolicy!=='never'&&
     (!sameCredentialTarget(profile,source.profile)||profile.provider!==source.profile.provider))
     throw fail('The duplicated connection target changed. Enter its password again before applying.');
    if(usedNames().has(profileNameKey(profile)))throw fail('Choose a unique profile name.');
    let sourcePassword;
    if(source.passwordPolicy==='forever'){
     sourcePassword=await secrets.get(secretKey(input.id));
     if(sourcePassword===undefined)throw fail('The saved database password is unavailable. Enter it again before duplicating this source.');
    }else if(source.passwordPolicy==='forSession')sourcePassword=sessionPasswords.get(input.id);
    else if(source.passwordPolicy==='untilRestart')sourcePassword=await readRunPassword(input.id);
    if(source.passwordPolicy!=='never'&&sourcePassword===undefined)
     throw fail('The database password is unavailable. Enter it again before duplicating this source.');
    if(profile.comment&&sourcePassword&&sourcePassword.length>=6&&profile.comment.includes(sourcePassword))
     throw fail('Do not put credentials in a data source comment.');
    const record={profile,revision:1,passwordPolicy:source.passwordPolicy,
     rememberPassword:source.rememberPassword,verifiedAt:null,observed:null};
    const next=new Map(records);
    next.set(profile.id,record);
    guard(ticket);
    await persist(next,
     source.passwordPolicy==='forever'?[{id:profile.id,value:sourcePassword}]:[],
     source.passwordPolicy==='untilRestart'&&sourcePassword!==undefined
      ?[{id:profile.id,value:JSON.stringify({sessionId:appSession,password:sourcePassword})}]:[]);
    if(source.passwordPolicy==='forSession'&&sourcePassword!==undefined)
     sessionPasswords.set(profile.id,sourcePassword);
    if(source.passwordPolicy==='untilRestart'&&sourcePassword!==undefined)
     runPasswords.set(profile.id,sourcePassword);
    return dto(record);
   });
  },
  schemas(request){const input=clone(request);return run(input.id,async(ticket,signal)=>{const record=records.get(input.id);if(!record)throw fail('Choose a saved connection.');const pass=await credentials(record.profile,input.password,{openBaoToken:input.openBaoToken,signal}),result=await verify(record.profile,pass,signal,{schemas:true,clientIdentityPassphrase:input.clientIdentityPassphrase,trustStorePassphrase:input.trustStorePassphrase,sshCredential:input.sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});guard(ticket);return result.schemas;});},
  federatedSelect(request) {
   const input = clone(request);
   return run(Array.isArray(input.sources) ? input.sources.map(source => source?.id) : [], async (ticket, signal) => {
    const { parseFederatedSelect, executeFederatedSelect } = require('./federated-select');
    const query = parseFederatedSelect(input.sql);
    if (!Array.isArray(input.sources) || input.sources.length !== 2 || input.sources[0]?.id === input.sources[1]?.id) throw fail('Choose two distinct saved database profiles.');
    const chosen = input.sources.map(source => {
     const record = records.get(source?.id);
     if (!record || record.revision !== source.revision) throw fail('A selected profile changed. Choose both sources again.');
     return { record, password: source.password, openBaoToken: source.openBaoToken, clientIdentityPassphrase:source.clientIdentityPassphrase, trustStorePassphrase:source.trustStorePassphrase, sshCredential:source.sshCredential };
    });
    const opened = [];
    try {
     for (const { record, password, openBaoToken, clientIdentityPassphrase, trustStorePassphrase, sshCredential } of chosen) {
      const pass = await credentials(record.profile, password, {openBaoToken,signal});
      const resource = await prepare(record.profile, pass, signal, {clientIdentityPassphrase,trustStorePassphrase,sshCredential,expectedAgentFingerprint:savedAgentFingerprint(record)});
      const item = { resource };
      opened.push(item);
      item.service = createService(resource.config);
     }
     guard(ticket);
     const result = await executeFederatedSelect(query, opened.map(({ service }) => ({
      catalog: () => service.metadata(),
      read: (sql, values, maxRows) => service.query(sql, { values, maxRows, timeoutMs: 10000 })
     })));
     guard(ticket);
     return result;
    } finally {
     const released = await Promise.allSettled(opened.map(async ({ service, resource }) => {
      try { await service?.dispose(); }
      finally { await resource.dispose(); }
     }));
     if (released.some(state => state.status === 'rejected')) throw fail('A federated connection did not close cleanly. Open a fresh review before retrying.');
    }
   });
  },
  disconnect(){
   const id=getActiveProfile()?.id;
   withdraw(id);
   // A test or a comparison of the source has a connection of its own and goes on, so this does not wait for it.
   return run([],async()=>{
    let closed=id;
    // A source that has become the active one while this waited is not the one that was meant. Where none was active, it is the one whose login was under way.
    await workbench.turns.run(areSeveral&&id!==undefined?id:everySource,()=>{
     const now=getActiveProfile()?.id;closed??=now;
     return (areSeveral?closed!==undefined&&isConnected(closed):now===closed)?disconnect(closed):undefined;
    });
    if(closed)forget(closed);
    return{disconnected:true};
   });
  },
   expireSessionPassword:id=>!disposed&&records.has(id)&&forget(id),
  remove(request){const input=clone(request);return run(everySource,async(ticket)=>{const record=records.get(input.id);if(!record)throw fail('The connection profile no longer exists.');if(input.expectedRevision!==record.revision)throw fail('This profile edit is stale. Reopen it.');requireClosedProfileConsoles(input.id);if(isConnected(input.id)){if(input.disconnect!==true)throw fail('Disconnect the active profile before removing it.');await workbench.turns.run(everySource,()=>isConnected(input.id)?disconnect(input.id):undefined);}guard(ticket);const next=new Map(records);next.delete(input.id);await persist(next,[{id:input.id,value:undefined}],[{id:input.id,value:undefined}]);sessionPasswords.delete(input.id);runPasswords.delete(input.id);return{removed:true};});},
  exportProfiles(){
   trusted();
   const profiles=list().map(({profile})=>{
    const p=clone(profile);delete p.id;
    if(p.tls.mode==='verify')p.tls={mode:'verify',serverName:p.tls.serverName,...(p.tls.clientIdentity&&{clientIdentity:p.tls.clientIdentity}),...(profileUsesJksTrust(p)&&{serverTrust:'jks'})};
    if(p.ssh)p.ssh={host:p.ssh.host,port:p.ssh.port,user:p.ssh.user,...(profileRequiresSshCredential(p)?
      {authentication:p.ssh.authentication,requiresLocalHostFingerprint:true}:{requiresLocalKeyAndKnownHosts:true})};
    if(p.transport)p.transport={kind:p.transport.kind};
    if(usesRdsIam(p))p.auth={kind:p.auth.kind,region:p.auth.region};
    if(usesOpenBao(p)||usesAzureMysqlEntra(p))p.auth={kind:p.auth.kind};
    return p;
   });
   const version=profiles.some(p=>p.sessionControl)?11:profiles.some(usesAzureMysqlEntra)?10:profiles.some(usesOpenBao)?9:profiles.some(isPasswordFree)?8:profiles.some(profileUsesJksTrust)?7:profiles.some(profileRequiresClientPassphrase)?6:profiles.some(p=>p.sessionLifecycle)?5:profiles.some(p=>p.writeProtection)?4:profiles.some(p=>p.auth)?3:profiles.some(p=>p.transport)?2:1;
   return{format:'RocketbrainConnectionProfiles',version,credentialsIncluded:false,profiles};
  },
  reviewProfileImport(request) {
   trusted();
   const input=clone(request), profiles=decodeProfiles(input), used=usedNames();
   const rows=profiles.map(profile=>{
    const key=profileNameKey(profile), conflicts=used.has(key);
    used.add(key);
    return { group:profile.group, name:profile.name, database:profile.database, conflicts };
   });
   return { revision, digest:profileDigest(input), rows, conflicts:rows.filter(item=>item.conflicts).length };
  },
  importProfiles(request, options){
   const input=clone(request);
   const approval=options && clone(options);
   return run(everySource,async ticket=>{
    const normalized=decodeProfiles(input),next=new Map(records),used=usedNames();
    if(approval&&(!['rename','skip'].includes(approval.strategy)||approval.review?.revision!==ticket||approval.review?.digest!==profileDigest(input))) {
     throw fail('The imported file or saved profiles changed. Review the import again.');
    }
    const reserved=new Set([...used,...normalized.map(profileNameKey)]);
    let imported=0, skipped=0, renamed=0;
    for(const profile of normalized) {
     if(approval&&used.has(profileNameKey(profile))) {
      if(approval.strategy==='skip') { skipped++; continue; }
      profile.name=availableCopyName(profile,reserved);
      renamed++;
     }
     used.add(profileNameKey(profile));
     reserved.add(profileNameKey(profile));
     next.set(profile.id,{profile,revision:1,rememberPassword:false,verifiedAt:null,observed:null});
     imported++;
    }
    if(next.size>MAX)throw fail('At most 32 connection profiles are supported.');
    guard(ticket);
    if(imported)await persist(next);
    return {imported,connectionsAttempted:0,...(approval&&{skipped,renamed})};
   });
  },
  async dispose(){if(disposed)return;disposed=true;revision++;for(const controller of controllers)controller.abort();await Promise.allSettled([...operations]);tlsReviews.clear();sessionPasswords.clear();runPasswords.clear();events.removeAllListeners();}
 };
 const datasetProfile = binding => {
  trusted();
  const record = records.get(binding?.id);
  if (!record || record.revision !== binding.revision) throw fail('The saved source profile changed. Choose the source and save a new comparison.');
  if (profileRequiresClientPassphrase(record.profile)) throw fail('This comparison opens its saved source in the background. Choose a source without an interactive client identity passphrase.');
  if (profileUsesJksTrust(record.profile)) throw fail('Choose a saved comparison source that connects without a JKS truststore passphrase.');
  if (profileRequiresSshCredential(record.profile)) throw fail('Choose a saved comparison source that connects without an interactive SSH credential.');
  if (usesOpenBao(record.profile)) throw fail('Choose a background comparison source that can connect without an interactive OpenBao token.');
  return record;
 };
 Object.defineProperty(api, 'datasetProfileSource', { value: {
  list() {
   trusted();
   return list().filter(({profile}) => !profileRequiresClientPassphrase(profile) && !profileUsesJksTrust(profile) && !profileRequiresSshCredential(profile) && !usesOpenBao(profile)).map(({ id, revision, profile, observed }) => ({ id, revision, label: profile.name,
    description: [profile.group, profile.database, observed?.serverVersion].filter(Boolean).join(' · ') }));
  },
  assertCurrent(binding) { datasetProfile(binding); },
  withProfile(binding, action) {
   return run(binding?.id, async (ticket, signal) => {
    const record = datasetProfile(binding);
    const { profile } = record;
    const pass = await credentials(profile);
    const resource = await prepare(profile, pass, signal, { forceReadOnly: true, expectedAgentFingerprint: savedAgentFingerprint(record) });
    let db;
    try {
     guard(ticket);
     db = createService(resource.config);
     const current = () => { guard(ticket); datasetProfile(binding); return !signal.aborted; };
     const result = await action({ db, guard: current, label: profile.name });
     current();
     return result;
    } finally {
     try { await db?.dispose(); }
     finally { await resource.dispose(); }
    }
   });
  }
 } });
 return api;
}
module.exports={sameCredentialTarget,normalizeProfile,normalizeProfileComment,normalizeDeclaredServerVersion,onlyDeclaredServerVersionChanged,createConnectionProfiles,persistedProfileOnFailure,profileRequiresClientPassphrase,profileUsesJksTrust,profileRequiresSshCredential};
