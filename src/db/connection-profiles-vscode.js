'use strict';
const {randomUUID,randomBytes}=require('node:crypto');
const {createConnectionProfiles,normalizeProfile,persistedProfileOnFailure,profileRequiresClientPassphrase,profileUsesJksTrust,profileRequiresSshCredential}=require('./connection-profiles');
const {createScopedConnectionProfiles}=require('./scoped-connection-profiles');
const {MysqlService}=require('./mysql');
const { usesOpenBao, normalizeOpenBao, reviewedEndpoint, inspectOpenBaoCa } = require('./openbao-credential');
const { usesAzureMysqlEntra } = require('./azure-mysql-entra');
const { transportLabel } = require('./local-transport');
const { createProfileTree, registerProfileCatalogViewer, sessionDescription } = require('./profile-session-view');
const { isConsoleSource, openSelectedExplorerDefaultConsole } = require('./explorer-default-console');
const { openProviderDefaultConsole, providerDefaultConsoleType } = require('./provider-default-console');
const { createDataSourceDialogSession } = require('./data-source-dialog-session');
const { readSourceFile, readSourceUrl } = require('./data-source-url');
const { parseDataSourceSnippet } = require('./datagrip-project-files');
const { createDataSourceTemplates } = require('./data-source-templates');
const { safeJdbcError } = require('./jdbc-safe-error');
const { providers, userJdbcEntryAvailable } = require('./data-source-provider-catalog');
const { createSqliteDialogAdapter } = require('./sqlite-dialog-adapter');
const { createDemoSqliteSource } = require('./demo-sqlite-source');
const { createDuckDbDialogAdapter } = require('./duckdb-dialog-adapter');
const { createDuckDbProfileTree } = require('./duckdb-profile-tree');
const { duckDbObjectTableRequest } = require('./duckdb-object-data');
const { createSqliteProfileTree } = require('./sqlite-profile-tree');
const { sqliteObjectTableRequest } = require('./sqlite-object-data');
const { createSqlServerDialogAdapter } = require('./sqlserver-dialog-adapter');
const { createLocalDbSetupAdapter } = require('./localdb-setup');
const { createSqlServerProfileTree } = require('./sqlserver-profile-tree');
const { createOracleDialogAdapter } = require('./oracle-dialog-adapter');
const { createOracleProfileTree } = require('./oracle-profile-tree');
const { validateOracleSelect } = require('./oracle-read-query');
const { createH2DialogAdapter, validateH2Select } = require('./h2-dialog-adapter');
const { createH2ProfileTree } = require('./h2-profile-tree');
const { createHSQLDBDialogAdapter, validateHSQLDBSelect } = require('./hsqldb-dialog-adapter');
const { createHSQLDBProfileTree } = require('./hsqldb-profile-tree');
const { createDerbyDialogAdapter } = require('./derby-dialog-adapter');
const { createDerbyProfileTree } = require('./derby-profile-tree');
const { createCockroachDialogAdapter } = require('./cockroach-dialog-adapter');
const { createCockroachProfileTree } = require('./cockroach-profile-tree');
const { createFirebirdDialogAdapter } = require('./firebird-dialog-adapter');
const { createFirebirdProfileTree } = require('./firebird-profile-tree');
const { createClickHouseDialogAdapter } = require('./clickhouse-dialog-adapter');
const { createClickHouseProfileTree } = require('./clickhouse-profile-tree');
const { projectionAt, projectionTarget } = require('./clickhouse-projection-navigation');
const { createDynamoDbLocalDialogAdapter } = require('./dynamodb-local-dialog-adapter');
const { createDynamoDbLocalProfileTree } = require('./dynamodb-local-profile-tree');
function connectionHtml(nonce){return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><style>body{font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);padding:20px;max-width:900px}form{display:grid;grid-template-columns:1fr 1fr;gap:12px}label{display:flex;flex-direction:column;gap:4px}input,select,button,textarea{font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border);padding:7px}fieldset,p,pre,.actions{grid-column:1/-1}fieldset{display:grid;grid-template-columns:1fr 1fr;gap:10px}button{cursor:pointer}[hidden]{display:none!important}pre{white-space:pre-wrap}h1{font-size:20px}.connection-tabs{display:flex;gap:6px;margin:12px 0}.connection-tabs button[aria-selected="true"]{border-bottom:2px solid var(--vscode-focusBorder)}#generalFields,#optionsFields{display:grid;grid-template-columns:1fr 1fr;gap:12px;grid-column:1/-1}#optionsFields h2{grid-column:1/-1;font-size:16px}</style></head><body><h1>Data Sources and Drivers · MySQL / MariaDB</h1><p>Profiles are stored in this workspace. A saved password goes into VS Code Secret Storage only after verification. The active catalog drives shared schema tools. Other saved profiles can keep dedicated SQL consoles and have their own read-only catalogs.</p><nav class="connection-tabs" aria-label="Data source settings"><button type="button" id="generalTab" aria-selected="true">General</button><button type="button" id="optionsTab" aria-selected="false">Options</button></nav><form id="form"><div id="generalFields"><label>Name<input id="name" required maxlength="120"></label><label>Group<input id="group" maxlength="80"></label><label>Color<select id="color"><option>none</option><option>red</option><option>orange</option><option>yellow</option><option>green</option><option>blue</option><option>purple</option></select></label><label>Transport<select id="transport"><option value="tcp">TCP/IP</option><option value="unix-socket">Unix socket</option><option value="named-pipe">Windows named pipe</option></select></label><fieldset id="tcpAddress"><legend>Network address</legend><label>Host<input id="host" required></label><label>Port<input id="port" type="number" min="1" max="65535" value="3306"></label></fieldset><label id="localAddress" hidden><span id="localAddressLabel">Socket path</span><input id="transportPath" required disabled maxlength="256" autocomplete="off" spellcheck="false"></label><label>User<input id="user" required></label><label>Schema<input id="database" required maxlength="64"></label><label id="authentication-field">Authentication<select id="authKind"><option value="password">Password</option><option value="password-free">No password</option><option value="openbao-kv2">OpenBao KV v2</option><option id="rds-auth-option" value="aws-rds-iam">AWS RDS IAM</option><option id="azure-auth-option" value="azure-mysql-entra">Azure MySQL · Microsoft Entra</option></select></label><p id="password-free-help" hidden>The server decides whether the selected database user can authenticate without a password.</p><label id="password-field">Password<input id="password" type="password" autocomplete="off"></label><label id="remember-field"><span>Remember password</span><input id="remember" type="checkbox"></label><fieldset id="iamSettings" hidden><legend>AWS RDS IAM</legend><label>Region<input id="awsRegion" maxlength="32"></label><label>Credential source<select id="awsSource"><option value="">Select credentials</option><option value="environment">AWS environment credentials</option><option value="profile">Named AWS CLI profile</option></select></label><label id="aws-profile-field">AWS CLI profile<input id="awsProfile" maxlength="128"></label></fieldset><fieldset id="azureSettings" hidden><legend>Azure CLI account</legend><label>User principal name<input id="azureAccount" required maxlength="254" autocomplete="off" spellcheck="false"></label><label>Tenant ID<input id="azureTenant" required maxlength="36" autocomplete="off" spellcheck="false"></label><label>Subscription ID<input id="azureSubscription" required maxlength="36" autocomplete="off" spellcheck="false"></label><p>Use an existing Azure CLI 2.54+ sign-in. Each new server connection requests a short-lived token for this account.</p></fieldset><fieldset id="openBaoSettings" hidden><legend>OpenBao KV v2 password reference</legend><label>OpenBao origin<input id="openBaoOrigin" type="url" required placeholder="https://bao.example.net"></label><label>Mount<input id="openBaoMount" required value="secret"></label><label>Relative secret path<input id="openBaoPath" required placeholder="database/team"></label><label>Password field<input id="openBaoField" required value="password"></label><label>Local CA PEM path<input id="openBaoCa" placeholder="Optional for trusted HTTPS" spellcheck="false"></label></fieldset><fieldset id="tlsSettings"><legend>Verified TLS</legend><label>Mode<select id="tls"><option value="disabled">Disabled</option><option value="verify">Verify CA and server identity</option></select></label><label>Certificate DNS name<input id="serverName" placeholder="Required for an IP connection"></label><label id="server-trust-field">Server trust source<select id="serverTrust"><option value="pem">PEM CA or system trust</option><option value="jks">JKS CA truststore</option></select></label><label id="ca-path-field">PEM CA certificate path<input id="caPath"></label><label id="trust-store-field" hidden>Local JKS truststore path<input id="trustStorePath" spellcheck="false"></label><label id="trust-passphrase-field" hidden>JKS truststore passphrase (this attempt only)<input id="trustStorePassphrase" type="password" autocomplete="off"></label><label id="client-identity-field">Client identity<select id="clientIdentity"><option value="none">None</option><option value="pem">PEM certificate and key</option><option value="encrypted-pem">PEM certificate and encrypted key</option><option value="pkcs12">PKCS#12 identity (.p12 / .pfx)</option></select></label><label id="client-cert-field">Client certificate path<input id="certPath"></label><label id="client-key-field">Client private-key path<input id="keyPath"></label><label id="client-pfx-field">PKCS#12 client identity path<input id="pfxPath"></label><label id="client-passphrase-field">Client key passphrase (this attempt only)<input id="clientPassphrase" type="password" autocomplete="off"></label></fieldset><fieldset id="sshSettings"><legend>SSH tunnel</legend><label><span>Enable SSH</span><input id="ssh" type="checkbox"></label><label>SSH host<input id="sshHost"></label><label>SSH port<input id="sshPort" type="number" value="22"></label><label>SSH user<input id="sshUser"></label><label id="ssh-known-hosts-field">Verified known_hosts path<input id="knownHostsPath"></label><label id="ssh-auth-field">SSH authentication<select id="sshAuth"><option value="default-agent">Default OpenSSH agent</option><option value="key-file">Private-key file</option><option value="selected-agent">Use one agent identity</option><option value="password">SSH password</option><option value="encrypted-key">Encrypted OpenSSH private key</option></select></label><label id="ssh-pin-field" hidden>Pinned SHA-256 host-key fingerprint<input id="sshHostFingerprint" maxlength="50" placeholder="SHA256:…" autocomplete="off" spellcheck="false"></label><label id="ssh-credential-field" hidden><span id="ssh-credential-label">SSH password (this attempt only)</span><input id="sshCredential" type="password" maxlength="4096" autocomplete="off"></label><label id="ssh-key-file-field" hidden>Private-key path<input id="privateKeyPath"></label><label id="ssh-agent-endpoint-field" hidden>Local agent pipe or socket<input id="sshAgentEndpoint" spellcheck="false" autocomplete="off"></label><label id="ssh-agent-key-field" hidden>OpenSSH Ed25519 public-key file<input id="sshAgentPublicKeyPath" spellcheck="false" autocomplete="off"></label></fieldset></div><div id="optionsFields" hidden><h2>Options</h2><fieldset><legend>Connection settings</legend><label>Session control<select id="sessionControl"><option value="legacy" disabled>Existing distribution</option><option value="single-shared">Single shared session</option><option value="shared-introspection">Two sessions: shared and introspection</option><option value="dedicated">Dedicated sessions</option></select></label></fieldset><fieldset><legend>Session lifecycle</legend><label style="grid-column:1/-1">Initialization SQL<textarea id="initialSql" rows="3" maxlength="2048" placeholder="SET SESSION time_zone = &apos;+00:00&apos;;" spellcheck="false"></textarea></label><label>Keep-alive interval (seconds)<input id="keepAliveSeconds" type="number" min="0" max="3600" value="0"></label><label>Idle disconnect (seconds)<input id="idleSeconds" type="number" min="0" max="86400" value="0"></label></fieldset><fieldset><legend>Write protection</legend><label><span>Lock this connection to read-only mode</span><input id="connectionReadOnly" type="checkbox"></label><label>Protected tables<textarea id="protectedTables" rows="3" maxlength="8400" placeholder="app.orders&#10;app.customers" spellcheck="false"></textarea><span>One schema.table per line</span></label></fieldset></div><p>Verify the SSH host key through a trusted source before setting its fingerprint or known_hosts file. Local transports use paths on the machine running this extension. Credentials and local paths are excluded from profile exports. Unsaved table edits and open transactions must be resolved before switching connections.</p><div class="actions"><button type="button" data-action="test">Test connection</button> <button type="button" data-action="save">Verify and save</button> <button type="button" data-action="connect">Save and connect</button></div><pre id="status" role="status"></pre></form><script nonce="${nonce}">
const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id);let editorId,busy=false,lastSshMode;
const localNames={'unix-socket':'Unix socket','named-pipe':'Windows named pipe'};
function syncClientIdentity(local,iam) {
 const tls = !local && !iam && $('tls').value === 'verify';
 const identity = $('clientIdentity').value;
 const pem = tls && ['pem','encrypted-pem'].includes(identity);
 const pfx = tls && identity === 'pkcs12';
 const unlock = pfx || pem && identity === 'encrypted-pem';
 for (const [field,input,visible,required] of [
  ['client-identity-field','clientIdentity',tls,false],['client-cert-field','certPath',pem,pem],
  ['client-key-field','keyPath',pem,pem],['client-pfx-field','pfxPath',pfx,pfx],
  ['client-passphrase-field','clientPassphrase',unlock,unlock]
 ]) {
  $(field).hidden = !visible; $(input).disabled = !visible; $(input).required = required;
 }
 if (!unlock) $('clientPassphrase').value = '';
}
function syncServerTrust(local, iam) {
 const verified = !local && $('tls').value === 'verify';
 const jks = verified && !iam && $('serverTrust').value === 'jks';
 for (const [field,input,visible,required] of [
  ['server-trust-field','serverTrust',verified&&!iam,false],
  ['ca-path-field','caPath',verified&&!jks,iam],
  ['trust-store-field','trustStorePath',jks,jks],
  ['trust-passphrase-field','trustStorePassphrase',jks,jks]
 ]) {
  $(field).hidden = !visible; $(input).disabled = !visible; $(input).required = visible && required;
 }
 if (!jks) $('trustStorePassphrase').value = '';
}
function tlsProfile() {
 if ($('tls').value !== 'verify') return {mode:'disabled'};
 const tls = {mode:'verify',serverName:$('serverName').value};
 if ($('serverTrust').value === 'jks') Object.assign(tls,{serverTrust:'jks',trustStorePath:$('trustStorePath').value});
 else tls.caPath = $('caPath').value;
 const identity = $('clientIdentity').value;
 if (identity === 'pkcs12') return {...tls,clientIdentity:identity,pfxPath:$('pfxPath').value};
 if (identity === 'encrypted-pem') tls.clientIdentity = identity;
 if (identity !== 'none') Object.assign(tls,{certPath:$('certPath').value,keyPath:$('keyPath').value});
 return tls;
}
function syncSsh(local, iam) {
 const enabled = !local && !iam && $('ssh').checked;
 const mode = $('sshAuth').value;
 const usesCredential = enabled && (mode === 'password' || mode === 'encrypted-key');
 if (!usesCredential || mode !== lastSshMode) $('sshCredential').value = '';
 lastSshMode = mode;
 $('ssh-credential-label').textContent = mode === 'encrypted-key' ? 'SSH key passphrase (this attempt only)' : 'SSH password (this attempt only)';
 for (const [field,input,visible,required] of [
  ['ssh-auth-field','sshAuth',enabled,false],
  ['ssh-known-hosts-field','knownHostsPath',enabled&&!usesCredential,true],
  ['ssh-pin-field','sshHostFingerprint',usesCredential,true],
  ['ssh-credential-field','sshCredential',usesCredential,true],
  ['ssh-key-file-field','privateKeyPath',enabled&&(mode==='key-file'||mode==='encrypted-key'),true],
  ['ssh-agent-endpoint-field','sshAgentEndpoint',enabled&&mode==='selected-agent',true],
  ['ssh-agent-key-field','sshAgentPublicKeyPath',enabled&&mode==='selected-agent',true]
 ]) {
  $(field).hidden = !visible; $(input).disabled = !visible; $(input).required = visible && required;
 }
}
function sshProfile() {
 if (!$('ssh').checked) return null;
 const mode = $('sshAuth').value;
 const target = {host:$('sshHost').value,port:Number($('sshPort').value),user:$('sshUser').value};
 if (mode === 'password' || mode === 'encrypted-key') {
  target.authentication = mode;
  target.hostFingerprint = $('sshHostFingerprint').value.trim();
 } else target.knownHostsPath = $('knownHostsPath').value;
 if (mode === 'selected-agent') target.agent = {endpoint:$('sshAgentEndpoint').value,publicKeyPath:$('sshAgentPublicKeyPath').value};
 if (mode === 'key-file' || mode === 'encrypted-key') target.privateKeyPath = $('privateKeyPath').value;
 return target;
}
function syncTransport(){
 const kind=$('transport').value, local=kind!=='tcp';
 for(const id of ['tcpAddress','tlsSettings','sshSettings']){$(id).hidden=local;$(id).disabled=local;}
 $('localAddress').hidden=!local;$('transportPath').disabled=!local;
 $('localAddressLabel').textContent=kind==='named-pipe'?'Local pipe name':'Absolute socket path';
 $('transportPath').placeholder=kind==='named-pipe'?'MySQL':'/var/run/mysqld/mysqld.sock';
 $('rds-auth-option').disabled=local;$('azure-auth-option').disabled=local;
 if(local&&['aws-rds-iam','azure-mysql-entra'].includes($('authKind').value))$('authKind').value='password';
 const iam=$('authKind').value==='aws-rds-iam',azure=$('authKind').value==='azure-mysql-entra',
  passwordFree=$('authKind').value==='password-free',openBao=$('authKind').value==='openbao-kv2';
 const cloud=iam||azure;
 const named=iam&&$('awsSource').value==='profile';
 $('password-free-help').hidden=!passwordFree;
 $('iamSettings').hidden=!iam;
 $('iamSettings').disabled=!iam;
 $('azureSettings').hidden=!azure;
 $('azureSettings').disabled=!azure;
 $('openBaoSettings').hidden=!openBao;
 $('openBaoSettings').disabled=!openBao;
 $('awsRegion').required=iam;
 $('awsSource').required=iam;
 $('aws-profile-field').hidden=!named;
 $('awsProfile').required=named;
 $('awsProfile').disabled=!named;
 for(const [field,input] of [['password-field','password'],['remember-field','remember']]){
  $(field).hidden=cloud||passwordFree||openBao;
  $(input).disabled=cloud||passwordFree||openBao;
 }
 if(cloud||passwordFree||openBao){$('password').value='';$('remember').checked=false;}
 $('tls').disabled=cloud;
 $('serverName').readOnly=cloud;
 $('port').readOnly=azure;
 $('host').placeholder=azure?'server.mysql.database.azure.com':'';
 $('caPath').required=iam;
 if(azure)$('port').value=3306;
 if(cloud){
  $('tls').value='verify';$('serverName').value=$('host').value;
  $('sshSettings').hidden=true;$('sshSettings').disabled=true;$('ssh').checked=false;
 }
 syncServerTrust(local,cloud);
 syncClientIdentity(local,cloud);
 syncSsh(local,cloud);
}
for(const id of ['transport','authKind','awsSource','tls','clientIdentity','serverTrust','ssh','sshAuth'])$(id).addEventListener('change',syncTransport);
$('host').addEventListener('input',()=>{if(['aws-rds-iam','azure-mysql-entra'].includes($('authKind').value))$('serverName').value=$('host').value;});
syncTransport();
function profile(){
 const tables=$('protectedTables').value.split(/\\r?\\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
  const dot=line.indexOf('.');
  if(dot<1||dot===line.length-1)throw Error('Enter each protected table as schema.table.');
  return{schema:line.slice(0,dot),name:line.slice(dot+1)};
 });
 const writeProtection={connectionReadOnly:$('connectionReadOnly').checked,tables};
 const sessionLifecycle={initialSql:$('initialSql').value,keepAliveSeconds:Number($('keepAliveSeconds').value),idleSeconds:Number($('idleSeconds').value)};
 const kind=$('transport').value;
 const common={name:$('name').value,group:$('group').value,color:$('color').value,user:$('user').value,database:$('database').value,writeProtection,...($('sessionControl').value!=='legacy'&&{sessionControl:$('sessionControl').value}),...((sessionLifecycle.initialSql.trim()||sessionLifecycle.keepAliveSeconds||sessionLifecycle.idleSeconds)&&{sessionLifecycle})};
 const auth=$('authKind').value==='password-free'?{auth:{kind:'password-free'}}:{};
 if($('authKind').value==='openbao-kv2'){
  auth.auth={kind:'openbao-kv2',origin:$('openBaoOrigin').value.trim(),mount:$('openBaoMount').value.trim(),
   secretPath:$('openBaoPath').value.trim(),field:$('openBaoField').value.trim(),
   ...($('openBaoCa').value.trim()&&{caPath:$('openBaoCa').value.trim()})};
 }
 if(kind!=='tcp')return{...common,...auth,transport:{kind,address:$('transportPath').value}};
 if($('authKind').value==='aws-rds-iam'){
  const host=$('host').value,source=$('awsSource').value;
  return{...common,host,port:Number($('port').value),tls:{mode:'verify',serverName:host,caPath:$('caPath').value},ssh:null,
   auth:{kind:'aws-rds-iam',region:$('awsRegion').value,source,...(source==='profile'?{profile:$('awsProfile').value}:{})}};
 }
 if($('authKind').value==='azure-mysql-entra'){
  const host=$('host').value;
  return{...common,host,port:3306,tls:{mode:'verify',serverName:host,caPath:$('caPath').value},ssh:null,
   auth:{kind:'azure-mysql-entra',account:$('azureAccount').value,tenant:$('azureTenant').value,subscription:$('azureSubscription').value}};
 }
 return{...common,...auth,host:$('host').value,port:Number($('port').value),tls:tlsProfile(),ssh:sshProfile()};}
function selectTab(name){$('generalFields').hidden=name!=='general';$('optionsFields').hidden=name!=='options';$('generalTab').setAttribute('aria-selected',String(name==='general'));$('optionsTab').setAttribute('aria-selected',String(name==='options'));}$('generalTab').addEventListener('click',()=>selectTab('general'));$('optionsTab').addEventListener('click',()=>selectTab('options'));
for(const b of document.querySelectorAll('[data-action]'))b.addEventListener('click',()=>{if(busy||!$('form').reportValidity())return;let draft;try{draft=profile();}catch(error){$('status').textContent=error.message;return;}busy=true;for(const x of document.querySelectorAll('button'))x.disabled=true;vscode.postMessage({editorId,type:b.dataset.action,profile:draft,password:$('password').value||undefined,clientIdentityPassphrase:$('clientPassphrase').value||undefined,trustStorePassphrase:$('trustStorePassphrase').value||undefined,sshCredential:$('sshCredential').disabled?undefined:$('sshCredential').value,rememberPassword:$('remember').checked});$('password').value='';$('clientPassphrase').value='';$('trustStorePassphrase').value='';$('sshCredential').value='';$('status').textContent='Verifying connection…';});
window.addEventListener('message',({data:m})=>{if(m.type==='model'){editorId=m.editorId;const p=m.profile;$('sessionControl').value=p.sessionControl||'legacy';$('initialSql').value=p.sessionLifecycle?.initialSql||'';$('keepAliveSeconds').value=p.sessionLifecycle?.keepAliveSeconds||0;$('idleSeconds').value=p.sessionLifecycle?.idleSeconds||0;$('connectionReadOnly').checked=p.writeProtection?.connectionReadOnly===true;$('protectedTables').value=(p.writeProtection?.tables||[]).map(table=>table.schema+'.'+table.name).join('\\n');$('transport').value=p.transport?.kind||'tcp';$('transportPath').value=p.transport?.address||'';for(const id of ['name','group','color','host','port','user','database'])$(id).value=p[id]??(id==='port'?3306:'');$('tls').value=p.tls?.mode||'disabled';for(const id of ['serverName','caPath','trustStorePath','certPath','keyPath','pfxPath'])$(id).value=p.tls?.[id]||'';$('serverTrust').value=p.tls?.serverTrust||'pem';$('trustStorePassphrase').value='';$('clientIdentity').value=p.tls?.clientIdentity||(p.tls?.certPath?'pem':'none');$('clientPassphrase').value='';$('ssh').checked=!!p.ssh;$('sshAuth').value=p.ssh?.authentication||(p.ssh?.agent?'selected-agent':p.ssh?.privateKeyPath?'key-file':'default-agent');$('sshHostFingerprint').value=p.ssh?.hostFingerprint||'';$('sshCredential').value='';$('sshAgentEndpoint').value=p.ssh?.agent?.endpoint||'';$('sshAgentPublicKeyPath').value=p.ssh?.agent?.publicKeyPath||'';for(const [id,k]of [['sshHost','host'],['sshPort','port'],['sshUser','user'],['knownHostsPath','knownHostsPath'],['privateKeyPath','privateKeyPath']])$(id).value=p.ssh?.[k]||(id==='sshPort'?22:'');$('remember').checked=m.hasSavedPassword===true;$('authKind').value=p.auth?.kind||'password';$('awsRegion').value=p.auth?.region||'';$('awsSource').value=p.auth?.source||'';$('awsProfile').value=p.auth?.profile||'';$('azureAccount').value=p.auth?.account||'';$('azureTenant').value=p.auth?.tenant||'';$('azureSubscription').value=p.auth?.subscription||'';$('openBaoOrigin').value=p.auth?.origin||'';$('openBaoMount').value=p.auth?.mount||'secret';$('openBaoPath').value=p.auth?.secretPath||'';$('openBaoField').value=p.auth?.field||'password';$('openBaoCa').value=p.auth?.caPath||'';syncTransport();}if(m.type==='result'){$('status').textContent=m.error||(m.result.profile?(m.result.connected?'Connected to ':'Verified and saved ')+m.result.profile.name+' · '+m.result.profile.database+(m.result.hasSavedPassword?' · password saved securely':''):'Verified '+m.result.database+' · '+m.result.serverVersion+(m.result.tls?' · TLS':'')+(m.result.serverTrust==='jks'?' · JKS CA trust':'')+(m.result.ssh?' · SSH':'')+(m.result.sshAgentFingerprint?' · '+m.result.sshAgentFingerprint:'')+(m.result.transport?' · '+localNames[m.result.transport.kind]:''));busy=false;for(const x of document.querySelectorAll('button'))x.disabled=false;}});vscode.postMessage({type:'ready'});
</script></body></html>`;}
async function reviewOpenBaoProfile(vscode, profile, previous) {
 if(!usesOpenBao(profile))return profile;
 let auth=profile.auth;
 if(auth.caPath){
  const caSha256=await inspectOpenBaoCa(auth.caPath);
  auth={...auth,caSha256};
 }
 auth=normalizeOpenBao(auth);
 if(JSON.stringify(auth)!==JSON.stringify(previous?.auth)){
  const action='Approve OpenBao Reference';
  const accepted=await vscode.window.showWarningMessage('Use this OpenBao reference for the database profile?',
   {modal:true,detail:[reviewedEndpoint(auth),'Password field '+auth.field,
    ...(auth.caSha256?['CA file SHA-256 '+auth.caSha256]:[])].join('\n')},action);
  if(accepted!==action)return null;
 }
 return {...profile,auth};
}
async function reviewAzureMysqlProfile(vscode, profile, previous) {
 if(!usesAzureMysqlEntra(profile))return profile;
 const selected=normalizeProfile(profile);
 const binding=value=>[value?.host,value?.port,value?.user,value?.tls?.caPath,value?.auth];
 if(JSON.stringify(binding(selected))!==JSON.stringify(binding(previous))){
  const action='Approve Azure CLI Account';
  const accepted=await vscode.window.showWarningMessage('Use this Azure CLI account to connect to Azure MySQL?',{
   modal:true,detail:[selected.host+' · '+selected.user,selected.auth.account,'Tenant '+selected.auth.tenant,
    'Subscription '+selected.auth.subscription,selected.tls.caPath?'CA roots '+selected.tls.caPath:'Default CA roots',
    'Azure CLI will request a database access token after the server TLS identity is verified.'].join('\n')},action);
  if(accepted!==action)return null;
 }
 return selected;
}
async function promptOpenBaoToken(vscode, profile) {
 const auth=normalizeOpenBao(profile.auth);
 return vscode.window.showInputBox({title:profile.name,password:true,ignoreFocusOut:true,
  prompt:'OpenBao token for '+reviewedEndpoint(auth)+' · this attempt only',
  validateInput:value=>value ? undefined : 'Enter the scoped OpenBao token.'});
}
async function promptProfileCredentials(vscode, record) {
 const profile = record.profile;
 if (profile.transport && !profile.transport.address) throw Error('Edit the connection and enter its local socket path or pipe name.');
 const jks = profileUsesJksTrust(profile);
 if (jks && !profile.tls.trustStorePath) throw Error('Select the local JKS truststore in the profile editor first.');
 const encrypted = profileRequiresClientPassphrase(profile);
 if (encrypted && !(profile.tls.pfxPath || profile.tls.keyPath)) throw Error('Select the local client identity files in the profile editor first.');
 const credentials = {};
 if(usesOpenBao(profile)){
  credentials.openBaoToken=await promptOpenBaoToken(vscode,profile);
  if(credentials.openBaoToken===undefined)return null;
 }
 if (!profile.auth && !(record.hasAvailablePassword || record.hasSavedPassword)) {
  credentials.password = await vscode.window.showInputBox({title:profile.name,
   prompt:'Database password · not saved by Connect',password:true,ignoreFocusOut:true});
  if (credentials.password === undefined) return null;
 }
 if (jks) {
  credentials.trustStorePassphrase = await vscode.window.showInputBox({title:profile.name,
   prompt:'JKS truststore passphrase · this attempt only',password:true,ignoreFocusOut:true,
   validateInput:value=>value ? undefined : 'Enter the JKS truststore passphrase.'});
  if (credentials.trustStorePassphrase === undefined) return null;
 }
 if (encrypted) {
  credentials.clientIdentityPassphrase = await vscode.window.showInputBox({title:profile.name,
   prompt:'Client identity passphrase · this attempt only',password:true,ignoreFocusOut:true,
   validateInput:value=>value ? undefined : 'Enter the client identity passphrase.'});
  if (credentials.clientIdentityPassphrase === undefined) return null;
 }
 if (profileRequiresSshCredential(profile)) {
  const name = profile.ssh.authentication === 'encrypted-key' ? 'SSH key passphrase' : 'SSH password';
  credentials.sshCredential = await vscode.window.showInputBox({title:profile.name,
   prompt:name+' · this attempt only',password:true,ignoreFocusOut:true,
   validateInput:value=>value ? undefined : 'Enter the '+name+'.'});
  if (credentials.sshCredential === undefined) return null;
 }
 return credentials;
}
async function reviewSessionModeChange(vscode, database, previous, next) {
 if(previous?.sessionControl===next?.sessionControl)return undefined;
 const connected=database.activeConnectionProfile?.()?.id===previous?.id||database.hasProfileConsole?.(previous?.id);
 if(!connected)return undefined;
 const answer=await vscode.window.showWarningMessage('Apply Changes',{
  modal:true,
  detail:'No keeps the connected sessions and their current mode until reconnect. Yes disconnects all sessions for this data source; uncommitted transactions will be rolled back. Finish active or uncertain work first.'
 },'No','Yes');
 return answer==='No'?'keep':answer==='Yes'?'disconnect':null;
}
function registerConnectionProfiles(context,vscode,{database,desktop=false,jdbc,sqlite,duckdb,getMode=()=>undefined,
 profileState=context.workspaceState,
 globalProfileState,
 getJavaHome=()=>vscode.workspace.getConfiguration?.('rocketbrain.java')?.get('javaHome'),
 createService=config=>new MysqlService(config,{reportActivity:database.activityLog?.createReporter()})}){
 const managerOptions={secrets:context.secrets,connect:database.connectMysql,disconnect:database.disconnectMysql,getActiveProfile:database.activeConnectionProfile,isTrusted:()=>vscode.workspace.isTrusted,createService,openProfileConsole:database.openProfileConsole,hasProfileConsole:database.hasProfileConsole,applySessionMode:database.applySessionMode,getJavaHome,sessionId:vscode.env?.sessionId};
 const projectManager=createConnectionProfiles({state:profileState,...managerOptions});
 const globalManager=desktop&&globalProfileState
  ? createConnectionProfiles({state:globalProfileState,...managerOptions}) : null;
 const manager=globalManager ? createScopedConnectionProfiles({project:projectManager,
  global:globalManager,activeProfile:database.activeConnectionProfile}) : projectManager;
 const editors=new Map(),dialogSessions=new Map(),dialogAutoConsoles=new Map(),sqlServerConsoles=new Map(),oracleConsoles=new Map(),h2Consoles=new Map(),hsqldbConsoles=new Map(),derbyConsoles=new Map(),cockroachConsoles=new Map(),subscriptions=[];let closed=false,schemaCatalog;
 const firebirdConsoles=new Map(),clickhouseConsoles=new Map(),dynamoDbLocalConsoles=new Map();
 const clickhouseNavigationBindings=new Map();
 const clickhouseProjectionDocuments=new Map(),clickhouseProjectionScheme='rocketbrain-clickhouse-projection';
 const templateAdapter=createDataSourceTemplates({state:context.globalState||profileState,
  isTrusted:()=>vscode.workspace.isTrusted});
 const events=new vscode.EventEmitter();
 const sqliteAdapter=sqlite&&createSqliteDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();}});
 const duckDbAdapter=duckdb&&createDuckDbDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  changed:()=>{
   const session=duckdb.savedSession?.();
   if(session&&!duckDbAdapter.list().some(row=>row.id===session.profileId&&
    row.revision===session.revision&&row.profile.client===session.profileClient&&
    row.profile.file===session.profileFile&&row.profile.name===session.name))duckdb.close?.();
   events.fire();database.refreshDatabaseExplorer?.();
  }});
 const sqlServerAdapter=createSqlServerDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this Microsoft JDBC driver JAR to execute under your account?',
   {modal:true,detail:plan.jar+'\nSHA-256 '+plan.sha256+'\nDriver class '+plan.driverClass+
    '\nUse a local artifact you trust. The JVM uses your account permissions and entered credentials.'},
   'Approve Exact JAR')==='Approve Exact JAR'});
 const localDbAdapter=createLocalDbSetupAdapter({isTrusted:()=>vscode.workspace.isTrusted});
 const dynamoDbLocalAdapter=createDynamoDbLocalDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();}});
 const oracleAdapter=createOracleDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local Oracle JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Classpath SHA-256 '+plan.classpathFingerprint,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR'});
 const h2Adapter=createH2DialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local H2 JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:async source=>await vscode.window.showWarningMessage(
   'Trust this H2 database before connecting?',
   {modal:true,detail:[source.name,source.file||source.endpoint,
    ...(source.sha256?['Database file SHA-256 '+source.sha256]:[]),source.warning,
    'H2 Java aliases may access host files with the database server account.'].join('\n\n')},
   'Trust H2 Database')==='Trust H2 Database'});
 const hsqldbAdapter=createHSQLDBDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local HSQLDB JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:async source=>await vscode.window.showWarningMessage(
   'Trust this HSQLDB database before connecting?',
   {modal:true,detail:[source.name,source.file||source.endpoint,
    ...(source.sha256?['Database files SHA-256 '+source.sha256]:[]),source.warning].join('\n\n')},
   'Trust HSQLDB Database')==='Trust HSQLDB Database'});
 const derbyAdapter=createDerbyDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow these local Apache Derby JDBC JARs to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    ...plan.libraries.map(item=>item.jar+' · SHA-256 '+item.sha256),
    'Classpath SHA-256 '+plan.classpathFingerprint,
    'Use only driver JARs you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JARs')==='Approve Exact JARs',
  approveSource:async source=>await vscode.window.showWarningMessage(
   'Trust this Apache Derby database before connecting?',
   {modal:true,detail:[source.name,source.file||source.endpoint,
    ...(source.sha256?['Database service SHA-256 '+source.sha256]:[]),source.warning].join('\n\n')},
   'Trust Derby Database')==='Trust Derby Database'});
 const cockroachAdapter=createCockroachDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local PostgreSQL JDBC driver JAR to execute for CockroachDB?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:async source=>await vscode.window.showWarningMessage(
   'Trust this CockroachDB cluster before connecting?',
   {modal:true,detail:[source.name,source.endpoint,
    source.tlsMode==='verify-full'?'Verified TLS with root CA '+source.ca:'Unencrypted numeric loopback only',
    source.warning].join('\n\n')},'Trust CockroachDB Cluster')==='Trust CockroachDB Cluster'});
 const firebirdAdapter=createFirebirdDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local Jaybird JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:async source=>await vscode.window.showWarningMessage(
   'Trust this Firebird database before connecting?',
   {modal:true,detail:[source.name,source.endpoint,source.warning].join('\n\n')},
   'Trust Firebird Database')==='Trust Firebird Database'});
 const clickhouseAdapter=createClickHouseDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local ClickHouse JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:async source=>await vscode.window.showWarningMessage(
   'Trust this ClickHouse database before connecting?',
   {modal:true,detail:[source.name,source.endpoint,source.warning].join('\n\n')},
   'Trust ClickHouse Database')==='Trust ClickHouse Database'});
 const unsupportedConsoleSource=node=>typeof node?.kind==='string'&&
  /^(?:jdbc|sqlite|duckdb|sqlserver|oracle|h2|hsqldb|derby|cockroach|firebird|clickhouse|dynamodb-local)-/u.test(node.kind);
 function publishConsoleAvailability(){
  const focused=database.selectedDatabaseExplorerItem?.();
  const sqlServerReady=vscode.workspace.isTrusted&&focused?.kind==='sqlserver-profile'&&
   sqlServerAdapter.session()?.profileId===focused.profileId;
  const oracleReady=vscode.workspace.isTrusted&&focused?.kind==='oracle-profile'&&
   oracleAdapter.active()?.id===focused.profileId;
  const h2Ready=vscode.workspace.isTrusted&&focused?.kind==='h2-profile'&&
   h2Adapter.session()?.profileId===focused.profileId;
  const hsqldbReady=vscode.workspace.isTrusted&&focused?.kind==='hsqldb-profile'&&
   hsqldbAdapter.session()?.profileId===focused.profileId;
  const derbyReady=vscode.workspace.isTrusted&&focused?.kind==='derby-profile'&&
   derbyAdapter.session()?.profileId===focused.profileId;
  const cockroachReady=vscode.workspace.isTrusted&&focused?.kind==='cockroach-profile'&&
   cockroachAdapter.session()?.profileId===focused.profileId;
  const firebirdReady=vscode.workspace.isTrusted&&focused?.kind==='firebird-profile'&&
   firebirdAdapter.session()?.profileId===focused.profileId;
  const clickhouseReady=vscode.workspace.isTrusted&&focused?.kind==='clickhouse-profile'&&
   clickhouseAdapter.session()?.profileId===focused.profileId;
  const dynamoDbLocalReady=vscode.workspace.isTrusted&&focused?.kind==='dynamodb-local-profile'&&
   dynamoDbLocalAdapter.session()?.profileId===focused.profileId;
  void vscode.commands.executeCommand?.('setContext','rocketbrain.dedicatedConsoleAvailable',
   Boolean(sqlServerReady||oracleReady||h2Ready||hsqldbReady||derbyReady||cockroachReady||firebirdReady||clickhouseReady||dynamoDbLocalReady||manager.list().length>0&&!unsupportedConsoleSource(focused)));
 }
 function publishProfiles() {
  void vscode.commands.executeCommand?.('setContext', 'rocketbrain.hasDatabaseProfiles',
   manager.list().length > 0 || Boolean(sqliteAdapter?.list().length) || Boolean(duckDbAdapter?.list().length) ||
   sqlServerAdapter.list().length > 0 || oracleAdapter.list().length > 0 || h2Adapter.list().length > 0 ||
    hsqldbAdapter.list().length > 0 || derbyAdapter.list().length > 0 || cockroachAdapter.list().length > 0 || firebirdAdapter.list().length > 0 || clickhouseAdapter.list().length > 0 || dynamoDbLocalAdapter.list().length > 0);
  publishConsoleAvailability();
  events.fire();
 }
 database.setDatasetProfileSource?.(manager.datasetProfileSource);
 const listSessions = database.profileSessionList || (() => []);
 const mysqlTree = createProfileTree(vscode, { changes: events.event, listProfiles: manager.list,
  activeProfile: database.activeConnectionProfile, listSessions });
 const duckDbSource=duckDbAdapter&&duckdb&&createDuckDbProfileTree(vscode,{adapter:duckDbAdapter,duckdb});
 const tree = {...mysqlTree,getChildren(parent){
  if(parent?.kind?.startsWith('duckdb-'))return duckDbSource?.getChildren(parent)||[];
  if(parent)return mysqlTree.getChildren(parent);
  const roots=mysqlTree.getChildren();
  return [...roots,...(duckDbSource?.getChildren()||[])];
 }};
 if(sqliteAdapter)database.attachSqliteSource?.(createSqliteProfileTree(vscode,{adapter:sqliteAdapter,sqlite}));
 if(duckDbSource)database.attachDuckDbSource?.(duckDbSource);
 database.attachSqlServerSource?.(createSqlServerProfileTree(vscode,{adapter:sqlServerAdapter}));
 subscriptions.push(vscode.workspace.onDidCloseTextDocument?.(document=>{
  sqlServerConsoles.delete(document.uri.toString());
  oracleConsoles.delete(document.uri.toString());
  h2Consoles.delete(document.uri.toString());
  hsqldbConsoles.delete(document.uri.toString());
  derbyConsoles.delete(document.uri.toString());
  cockroachConsoles.delete(document.uri.toString());
  firebirdConsoles.delete(document.uri.toString());
  clickhouseConsoles.delete(document.uri.toString());
  clickhouseNavigationBindings.delete(document.uri.toString());
  if(document.uri.scheme===clickhouseProjectionScheme)
   clickhouseProjectionDocuments.delete(document.uri.path.split('/')[1]);
  dynamoDbLocalConsoles.delete(document.uri.toString());
 })||{dispose(){}});
 database.attachOracleSource?.(createOracleProfileTree(vscode,{adapter:oracleAdapter}));
 database.attachH2Source?.(createH2ProfileTree(vscode,{adapter:h2Adapter}));
 database.attachHSQLDBSource?.(createHSQLDBProfileTree(vscode,{adapter:hsqldbAdapter}));
 database.attachDerbySource?.(createDerbyProfileTree(vscode,{adapter:derbyAdapter}));
 database.attachCockroachSource?.(createCockroachProfileTree(vscode,{adapter:cockroachAdapter}));
 database.attachFirebirdSource?.(createFirebirdProfileTree(vscode,{adapter:firebirdAdapter}));
 database.attachClickHouseSource?.(createClickHouseProfileTree(vscode,{adapter:clickhouseAdapter}));
 subscriptions.push(vscode.workspace.registerTextDocumentContentProvider?.(clickhouseProjectionScheme,{
  provideTextDocumentContent(uri){
   if(closed||!vscode.workspace.isTrusted)return '-- ClickHouse projection definition unavailable.';
   return clickhouseProjectionDocuments.get(uri.path.split('/')[1])||
    '-- ClickHouse projection definition expired. Reopen it from Database Explorer.';
  }
 })||{dispose(){}});
 function projectionDocument(definition,name){
  const id=randomUUID();
  const fileName=String(name||'projection').replace(/[^A-Za-z0-9._-]/gu,'_').slice(0,60)||'projection';
  while(clickhouseProjectionDocuments.size>=32)
   clickhouseProjectionDocuments.delete(clickhouseProjectionDocuments.keys().next().value);
  clickhouseProjectionDocuments.set(id,definition);
  return {id,uri:vscode.Uri.parse(clickhouseProjectionScheme+':/'+id+'/'+fileName+'.sql')};
 }
 subscriptions.push(vscode.languages?.registerDefinitionProvider?.([
  {language:'sql',scheme:'untitled'}, {language:'sql',scheme:'file'}
 ],{async provideDefinition(document,position,token){
  const key=document?.uri?.toString();
  const binding=clickhouseNavigationBindings.get(key);
  if(!binding||closed||!vscode.workspace.isTrusted||document.languageId!=='sql'||
     !['file','untitled'].includes(document.uri.scheme)||token?.isCancellationRequested)return;
  const version=document.version;
  const reference=projectionAt(document.getText(),document.offsetAt(position));
  if(!reference)return;
  const opened=clickhouseAdapter.session();
  const current=()=>{
   if(closed||!vscode.workspace.isTrusted||token?.isCancellationRequested||document.isClosed||
      document.version!==version||clickhouseNavigationBindings.get(key)!==binding||
      clickhouseConsoles.get(key)!==binding.connectionId||
      !clickhouseAdapter.list().some(row=>row.id===binding.profileId&&row.revision===binding.revision))return false;
   const session=clickhouseAdapter.session();
   return session?.profileId===binding.profileId&&session.revision===binding.revision&&
    session.connectionId===binding.connectionId;
  };
  if(!current())return;
  const target=projectionTarget(reference,opened);
  if(!target)return;
  try{
   const definition=await clickhouseAdapter.projectionDefinition(target);
   if(!current())return;
   const {uri}=projectionDocument(definition,reference.projectionName);
   return new vscode.Location(uri,new vscode.Position(3,0));
  }catch{return;}
 }})||{dispose(){}});
 database.attachDynamoDbLocalSource?.(createDynamoDbLocalProfileTree(vscode,{adapter:dynamoDbLocalAdapter}));
 let showCatalog;
 async function chooseSession(value) {
  if (value?.profileId && value?.sessionId) return { profileId: value.profileId, sessionId: value.sessionId,
   ...(value.right === true ? { right: true } : {}), ...(value.preview === true ? { preview: true } : {}) };
  const byId = new Map(manager.list().map(row => [row.id, row.profile]));
  const choices = listSessions().filter(session => byId.has(session.profileId)).map(session => ({
   label: byId.get(session.profileId).name + ' · SQL console ' + session.id.split('-').at(-1),
   description: sessionDescription(session), target: { profileId: session.profileId, sessionId: session.id }
  }));
  if (!choices.length) throw Error('Open a dedicated SQL console from a saved connection first.');
  return (await vscode.window.showQuickPick(choices, { title: 'Database Profile Sessions' }))?.target;
 }
 const choose=async value=>{const id=(typeof value==='string'?value:value?.profileId)||(desktop?database.selectedDatabaseProfileId?.():undefined);if(id)return manager.list().find(r=>r.id===id);return(await vscode.window.showQuickPick(manager.list().map(r=>({label:r.profile.name,description:r.profile.database+' @ '+(transportLabel(r.profile.transport)||r.profile.host),value:r})),{title:'Database connection'}))?.value;};
 const pass=async record=>promptProfileCredentials(vscode,{...record,
  hasAvailablePassword:await manager.availablePassword(record.id)});
 function trusted(){if(closed||!vscode.workspace.isTrusted)throw Error('Trust this open workspace before managing connections.');}
 async function openScopedDefaultQuery(provider,target,adapter,session,content,consoles,onBind){
  trusted();
  const row=adapter.list().find(item=>item.id===target?.profileId&&item.revision===target?.revision);
  const opened=session();
  if(!row||!opened||opened.connectionId===undefined||
   (opened.profileId||opened.id)!==row.id||opened.revision!==row.revision)
   throw Error('The selected data source changed. Select it again in Database Explorer.');
  const connectionId=opened.connectionId;
  const assertCurrent=()=>{
   trusted();
   const current=session();
   if(!adapter.list().some(item=>item.id===row.id&&item.revision===row.revision)||
    !current||current.connectionId!==connectionId||
    (current.profileId||current.id)!==row.id||current.revision!==row.revision)
    throw Error('The selected data source changed. Select it again in Database Explorer.');
  };
  return openProviderDefaultConsole(context,vscode,{provider,profileId:row.id,language:'sql',
   content:typeof content==='function'?content(opened):content,
   fileUri:target.fileUri,right:target.right,preview:target.preview,
   assertCurrent,bind:document=>{consoles.set(document.uri.toString(),connectionId);
    onBind?.(document,{profileId:row.id,revision:row.revision,connectionId});}});
 }
 function oracleQueryContent(opened){
  const table=(opened.catalog?.objects||[]).find(object=>{
   try {validateOracleSelect(`SELECT * FROM ${object.schema}.${object.name}`,opened.catalog.objects);return true;}
   catch{return false;}
  });
  return table?`SELECT * FROM ${table.schema}.${table.name};\n`:
   '-- Choose an observed ordinary Oracle table and enter one simple SELECT.\n';
 }
 function clickhouseQueryContent(opened){
  const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
  const candidate=(opened.objects||[]).map(object=>
   `SELECT * FROM ${quote(object.catalog||object.schema||opened.connection.catalog)}.${quote(object.name)};`)[0];
  return candidate?candidate+'\n':'-- Enter one simple ClickHouse SELECT. Use a least-privilege database account.\n';
 }
 async function reviewConnectionTrust(){
  if(closed)return false;
  if(vscode.workspace.isTrusted)return true;
  const folders=vscode.workspace.workspaceFolders;
  if(!Array.isArray(folders)||!folders.length)return false;
  const sameWorkspace=()=>{
   const current=vscode.workspace.workspaceFolders;
   return Array.isArray(current)&&current.length===folders.length&&current.every((folder,index)=>
    folder.uri?.scheme===folders[index].uri?.scheme&&folder.uri?.fsPath===folders[index].uri?.fsPath);
  };
  if(desktop){
   for(const folder of folders){
    if(!sameWorkspace())return false;
    if(folder.uri?.scheme!=='file'||!folder.uri.fsPath)return false;
    const result=await vscode.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
     {path:folder.uri.fsPath,purpose:'database'});
    if(result?.status!=='trusted'||!sameWorkspace())return false;
   }
  }else if(typeof vscode.workspace.requestWorkspaceTrust==='function'){
   await vscode.workspace.requestWorkspaceTrust({message:
    'Trust this project before connecting to a database. Connection settings and drivers can execute code.'});
  }
  return !closed&&sameWorkspace()&&vscode.workspace.isTrusted;
 }
 async function chooseSchemaComparisonOrigin({includeStoredObjects=false}={}){
  trusted();
  const choices=manager.list().map(row=>({label:row.profile.name,
   description:[row.profile.group,row.profile.database].filter(Boolean).join(' · '),
   detail:row.profile.user+' @ '+(transportLabel(row.profile.transport)||row.profile.host+':'+row.profile.port),row}));
  if(!choices.length)throw Error('Save a database connection to use as the schema comparison origin.');
  const selected=await vscode.window.showQuickPick(choices,{title:'Choose Read-Only Schema Origin',matchOnDescription:true,matchOnDetail:true});
  trusted();
  if(!selected)return;
  const credentials=await pass(selected.row);
  trusted();
  if(!credentials)return;
  const {id,revision}=selected.row;
  return manager.captureSchemaComparisonOrigin({id,revision,includeStoredObjects,...credentials});
 }
 async function handle(id,message){trusted();const record=editors.get(id);if(!record||record.busy)throw Error('This connection editor is closed or busy.');if(message.type==='ready'){record.panel.webview.postMessage({type:'model',editorId:id,profile:record.profile,hasSavedPassword:record.hasSavedPassword});return;}
  if(message.editorId!==id||!['test','save','connect'].includes(message.type))throw Error('Invalid connection editor action.');record.busy=true;
  try{if(!message.profile||typeof message.profile!=='object'||Object.hasOwn(message.profile,'id'))throw Error('Reopen the connection editor.');const draft={...structuredClone(message.profile),id:record.profile.id};const reviewed=await reviewAzureMysqlProfile(vscode,draft,record.profile);if(!reviewed)throw Error('The Azure CLI account was not approved.');const profile=await reviewOpenBaoProfile(vscode,reviewed,record.profile);if(!profile)throw Error('The OpenBao reference was not approved.');const sessionModeApply=message.type==='test'?undefined:await reviewSessionModeChange(vscode,database,record.profile,profile);if(sessionModeApply===null)throw Error('Session mode change was cancelled.');if(sessionModeApply==='keep'&&message.type==='connect')throw Error('Use Verify and save to retain the connected sessions.');const openBaoToken=usesOpenBao(profile)?await promptOpenBaoToken(vscode,profile):undefined;if(usesOpenBao(profile)&&openBaoToken===undefined)throw Error('The OpenBao token entry was cancelled.');let result;if(message.type==='test')result=await manager.test({profile,password:message.password,openBaoToken,clientIdentityPassphrase:message.clientIdentityPassphrase,trustStorePassphrase:message.trustStorePassphrase,sshCredential:message.sshCredential});else{result=await manager.save({profile,password:message.password,openBaoToken,sessionModeApply,clientIdentityPassphrase:message.clientIdentityPassphrase,trustStorePassphrase:message.trustStorePassphrase,sshCredential:message.sshCredential,rememberPassword:message.rememberPassword===true,expectedRevision:record.revision,connectAfterSave:message.type==='connect' });record.profile=result.profile;record.revision=result.revision;record.hasSavedPassword=result.hasSavedPassword;if(sessionModeApply==='keep')void vscode.window.showInformationMessage('Existing sessions keep their current session mode. Reconnect this data source to use the new mode.');}await record.panel.webview.postMessage({type:'result',result});return result;}catch(error){const persisted=persistedProfileOnFailure(error),saved=persisted&&persisted.id===record.profile.id?manager.list().find(row=>row.id===persisted.id&&row.revision===persisted.revision):null,changed=Boolean(saved);if(saved){record.profile=saved.profile;record.revision=saved.revision;record.hasSavedPassword=saved.hasSavedPassword;}await record.panel.webview.postMessage({type:'result',error:(changed?'Profile saved. Connection setup did not finish: ':'')+error.message});throw error;}finally{record.busy=false;}}
 async function openEditor(value,draft){trusted();const saved=value?await choose(value):null;if(value&&!saved)throw Error('This connection profile no longer exists.');const id=randomUUID(),profile=saved?.profile||{id:randomUUID(),name:'My database',group:'',color:'none',host:'127.0.0.1',port:3306,user:'',database:'',tls:{mode:'disabled'},ssh:null,sessionControl:'single-shared',...draft};const panel=vscode.window.createWebviewPanel('rocketbrain.connectionEditor',saved?'Edit '+profile.name:'New database connection',vscode.ViewColumn.Active,{enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[]});panel.webview.html=connectionHtml(randomBytes(24).toString('hex'));editors.set(id,{panel,profile,revision:saved?.revision,hasSavedPassword:saved?.hasSavedPassword,busy:false});subscriptions.push(panel.onDidDispose(()=>editors.delete(id)),panel.webview.onDidReceiveMessage(message=>handle(id,message).catch(()=>{})));return{editorId:id,profile:structuredClone(profile)};}
 const command=(id,action)=>subscriptions.push(vscode.commands.registerCommand(id,async(...args)=>{try{return await action(...args);}catch(error){
  const message=/^ROCKETBRAIN_JDBC(?:_|$)/u.test(error?.code||'')
   ?safeJdbcError(error) : error.message;
  await vscode.window.showErrorMessage('Rocketbrain: '+message);}}));
 let demoSqlite;
 command('rocketbrain.connections.demoSqlite',async()=>{
  trusted();
  if(!sqliteAdapter||!sqlite)throw Error('The SQLite data source adapter is unavailable.');
  if(!context.globalStorageUri?.fsPath)throw Error('The Demo SQLite storage directory is unavailable.');
  demoSqlite??=createDemoSqliteSource({directory:context.globalStorageUri.fsPath,
   wasmFile:require('node:path').join(context.extensionPath,'dist','sql-wasm.wasm'),
   adapter:sqliteAdapter,sqlite,isTrusted:()=>vscode.workspace.isTrusted,
   openQuery:name=>vscode.commands.executeCommand('rocketbrain.sqlite.newQuery',name)});
  const controller=new AbortController();
  return vscode.window.withProgress({location:vscode.ProgressLocation.Notification,
   title:'Creating Demo SQLite',cancellable:true},async(_progress,token)=>{
    const cancellation=token.onCancellationRequested(()=>controller.abort());
    if(token.isCancellationRequested)controller.abort();
    try{return await demoSqlite(controller.signal);}
    catch(error){if(error.code==='ROCKETBRAIN_SQLITE_CANCELED')return;throw error;}
    finally{cancellation.dispose();}
  });
 });
 function savedSourceCount(){
  if(closed)throw Error('Connection management is closed.');
  let jdbcProfiles=[],customJdbcSources=[];
  try{jdbcProfiles=jdbc?.dialogAdapter?.list()||[];
   customJdbcSources=jdbc?.dialogSourceAdapter?.list()||[];
  }catch{ /* The untrusted home still shows the provider menu. */ }
  return manager.list().length+jdbcProfiles.length+customJdbcSources.length+(sqliteAdapter?.list().length||0)+
   (duckDbAdapter?.list().length||0)+sqlServerAdapter.list().length+oracleAdapter.list().length+h2Adapter.list().length+
   hsqldbAdapter.list().length+derbyAdapter.list().length+cockroachAdapter.list().length+firebirdAdapter.list().length+
   clickhouseAdapter.list().length+dynamoDbLocalAdapter.list().length;
 }
 command('rocketbrain.connections.homeState',()=>{
  return {hasProfiles:savedSourceCount()>0,
   providers:providers.map(provider=>{
    const {id,name,referenceTier,dialogAdapter,rocketbrainDialogStatus}=provider;
    const userJdbc=userJdbcEntryAvailable(provider,jdbc?.dialogDriverAdapter,jdbc?.dialogSourceAdapter);
    return {id,name,referenceTier,available:Boolean(userJdbc||dialogAdapter&&
      (dialogAdapter!=='postgresql'||jdbc?.dialogAdapter)&&
      (dialogAdapter!=='sqlite'||sqliteAdapter)&&
      (dialogAdapter!=='duckdb'||duckDbAdapter)&&
      (dialogAdapter!=='sqlserver'||sqlServerAdapter)&&
      (dialogAdapter!=='localdb'||localDbAdapter)&&
      (dialogAdapter!=='oracle'||oracleAdapter)&&
      (dialogAdapter!=='h2'||h2Adapter)&&
      (dialogAdapter!=='hsqldb'||hsqldbAdapter)&&
      (dialogAdapter!=='derby'||derbyAdapter)&&
      (dialogAdapter!=='cockroach'||cockroachAdapter)&&
      (dialogAdapter!=='firebird'||firebirdAdapter)&&
      (dialogAdapter!=='clickhouse'||clickhouseAdapter)&&
      (dialogAdapter!=='dynamodb-local'||dynamoDbLocalAdapter)),
     rocketbrainDialogStatus:userJdbc?'user-jdbc-entry':rocketbrainDialogStatus};
   })};
 });
 command('rocketbrain.connections.localDbInstances',async()=>{
  trusted();
  return localDbAdapter.discover();
 });
 command('rocketbrain.connections.dialogOpen',async options=>{
  if(closed)throw Error('Connection management is closed.');
  if(dialogSessions.size>=8)throw Error('Close an existing Data Sources and Drivers dialog first.');
  let clipboardProfile;
  if(options?.importFromClipboard){
   trusted();
   clipboardProfile=parseDataSourceSnippet(await vscode.env.clipboard.readText());
  }
  const sessionId=randomUUID();
  const session=createDataSourceDialogSession(manager,{
   isTrusted:()=>vscode.workspace.isTrusted,
   selectedId:clipboardProfile?undefined:options?.selectedId,
   engine:clipboardProfile?undefined:options?.engine,
   startDuplicate:clipboardProfile?false:options?.startDuplicate,
   clipboardProfile,
   jdbcAdapter:jdbc?.dialogAdapter,driverAdapter:jdbc?.dialogDriverAdapter,
   customJdbcAdapter:jdbc?.dialogSourceAdapter,
    sqliteAdapter,duckDbAdapter,sqlServerAdapter,localDbAdapter,oracleAdapter,h2Adapter,hsqldbAdapter,derbyAdapter,cockroachAdapter,firebirdAdapter,clickhouseAdapter,dynamoDbLocalAdapter,templateAdapter,
   schemaCatalog,database,
   async connectSaved({id,revision,engine,credential,openConsole}){
    trusted();
    if(engine==='mysql'||engine==='mariadb'){
     const current=manager.list().find(row=>row.id===id&&row.revision===revision&&
      (!row.profile.provider||row.profile.provider===engine));
     if(!current)throw Error('The saved data source changed before connecting. Reopen it.');
     const connected=await manager.connect({id,password:credential?.password,
      openBaoToken:credential?.openBaoToken,
      clientIdentityPassphrase:credential?.clientIdentityPassphrase,
      trustStorePassphrase:credential?.trustStorePassphrase,
      sshCredential:credential?.sshCredential});
     trusted();
     const saved=manager.list().find(row=>row.id===id&&row.revision===revision&&
      (!row.profile.provider||row.profile.provider===engine));
     if(!saved)throw Error('The saved data source changed while connecting. Reopen it.');
     database.refreshDatabaseExplorer?.();
     const canOpenConsole=desktop&&getMode()==='datagrip'&&openConsole===true&&
      (saved.hasAvailablePassword||saved.hasSavedPassword||saved.profile.auth?.kind==='password-free')&&
      !profileUsesJksTrust(saved.profile)&&!profileRequiresClientPassphrase(saved.profile)&&
      !profileRequiresSshCredential(saved.profile)&&!usesOpenBao(saved.profile);
     if(canOpenConsole){
      // The main editor cannot open until the auxiliary modal is closed.
      const queued=dialogAutoConsoles.get(sessionId)||new Set();
      queued.add(id);dialogAutoConsoles.set(sessionId,queued);
     }
     return connected;
    }
    const adapter={postgresql:jdbc?.dialogAdapter,sqlserver:sqlServerAdapter,
     oracle:oracleAdapter,clickhouse:clickhouseAdapter}[engine];
    if(!adapter?.list().some(row=>row.id===id&&row.revision===revision))
     throw Error('The saved data source changed before connecting. Reopen it.');
    const connected=await adapter.openSaved({id,revision,password:credential?.password});
    trusted();
    if(!adapter.list().some(row=>row.id===id&&row.revision===revision))
     throw Error('The saved data source changed while connecting. Reopen it.');
    if(engine==='postgresql'){
     await vscode.commands.executeCommand('setContext','rocketbrain.jdbcConnected',Boolean(jdbc?.active?.()));
     await vscode.commands.executeCommand('setContext','rocketbrain.postgreSqlPlans',Boolean(jdbc?.supportsPostgreSqlPlans?.()));
     await vscode.commands.executeCommand('setContext','rocketbrain.postgreSqlMeasurements',Boolean(jdbc?.supportsPostgreSqlMeasurements?.()));
     await vscode.commands.executeCommand('setContext','rocketbrain.postgreSqlGrid',Boolean(jdbc?.supportsPostgreSqlGrid?.()));
    }
    database.refreshDatabaseExplorer?.();
    return connected;
   }
  });
  let notice;
  try{
   // The rows of New: a source from a URL or a file, and the window on another of its sections.
   if(options?.url!==undefined||options?.file!==undefined){
    trusted();
    const row=session.snapshot().selected;
    if(!row?.engine)throw Error('This driver cannot be set up from a URL or a file yet.');
    const found=options.url!==undefined?readSourceUrl(row.engine,options.url):readSourceFile(row.engine,options.file);
    const taken=new Set(session.snapshot().dataSources.filter(item=>item.id!==row.profile.id).map(item=>item.name.toLocaleLowerCase()));
    let name=found.name.slice(0,120),number=2;
    while(taken.has(name.toLocaleLowerCase()))name=`${found.name.slice(0,110)} [${number++}]`;
    await session.dispatch({action:'edit',values:{...found.values,name}});
    if(found.secret)notice={kind:'url',message:'The password in the URL was left out. Enter it in Password.'};
   }
   if(['Drivers','Data Source Templates','DDL Mappings'].includes(options?.section)){
    await session.dispatch({action:'section',value:options.section});
    if(options.section==='Drivers'&&options.addDriver===true)await session.dispatch({action:'driverAdd'});
   }
  }catch(error){session.dispose();throw error;}
  dialogSessions.set(sessionId,session);
  const opened=session.snapshot();
  return {sessionId,...opened,problem:opened.problem??notice??null};
 });
 command('rocketbrain.connections.dialogAction',async request=>{
  if(closed)throw Error('Connection management is closed.');
  const session=dialogSessions.get(request?.sessionId);
  if(!session)throw Error('Reopen Data Sources and Drivers.');
  const {sessionId,...action}=request;
  const result=await session.dispatch(action);
  const autoConsoleProfileIds=[...(dialogAutoConsoles.get(sessionId)||[])];
  if(result?.closed){dialogSessions.delete(sessionId);dialogAutoConsoles.delete(sessionId);session.dispose();}
  if(action.action==='apply'||action.action==='ok')publishProfiles();
  return autoConsoleProfileIds.length?{...result,autoConsoleProfileIds}:result;
 });
 command('rocketbrain.connections.sqlitePickFile',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select an Existing SQLite Database',
   openLabel:'Choose File',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'SQLite database':['sqlite','sqlite3','db','db3'],'All files':['*']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local SQLite file on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.duckDbPickFile',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select an Existing DuckDB Database',
   openLabel:'Choose File',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'DuckDB database':['duckdb','db']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local DuckDB file on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.duckDbPickClient',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Installed DuckDB CLI Executable',
   openLabel:'Choose CLI',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   ...(process.platform==='win32'?{filters:{Executable:['exe']}}:{})})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local DuckDB CLI on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.sqlServerPickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Microsoft JDBC Driver JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local JDBC driver JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.h2PickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Local H2 JDBC Driver JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local H2 JDBC JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.h2PickFile',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Existing H2 Database File',
   openLabel:'Choose File',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'H2 database':['db']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority||!file.fsPath.toLowerCase().endsWith('.mv.db'))
   throw Error('Choose an existing local .mv.db file on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.hsqldbPickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Local HSQLDB JDBC Driver JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local HSQLDB JDBC JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.hsqldbPickDirectory',async()=>{
  trusted();
  const [folder]=await vscode.window.showOpenDialog({title:'Select Existing HSQLDB Database Directory',
   openLabel:'Choose Directory',canSelectFiles:false,canSelectFolders:true,canSelectMany:false})||[];
  if(!folder)return;
  if(folder.scheme!=='file'||folder.authority)throw Error('Choose a local HSQLDB directory on this extension host.');
  return folder.fsPath;
 });
 command('rocketbrain.connections.derbyPickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Local Apache Derby derbytools.jar',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local Derby JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.derbyPickDatabase',async()=>{
  trusted();
  const [folder]=await vscode.window.showOpenDialog({title:'Select Existing Apache Derby Database Directory',
   openLabel:'Choose Database',canSelectFiles:false,canSelectFolders:true,canSelectMany:false})||[];
  if(!folder)return;
  if(folder.scheme!=='file'||folder.authority)throw Error('Choose a local Derby database on this extension host.');
  return folder.fsPath;
 });
 command('rocketbrain.connections.firebirdPickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Local Jaybird JDBC JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local Jaybird JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.connections.clickhousePickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select Local ClickHouse JDBC JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local ClickHouse JDBC JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.sqlServer.openSaved',async target=>{
  trusted();
  const row=sqlServerAdapter.list().find(item=>item.id===target?.profileId&&item.revision===target.revision);
  if(!row)throw Error('The SQL Server data source changed. Reopen Database Explorer.');
  const password=await vscode.window.showInputBox({title:'SQL Server Password · '+row.profile.name,
   password:true,ignoreFocusOut:true,prompt:'Enter the password for this connection. It is not saved.'});
  if(password===undefined)return;
  return sqlServerAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.sqlServer.disconnect',()=>{trusted();sqlServerAdapter.closeSaved();});
 command('rocketbrain.sqlServer.openObject',async target=>{
  trusted();
  const request=sqlServerAdapter.objectRequest(target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.sqlServer.newQuery',async()=>{
  trusted();
  const session=sqlServerAdapter.session();
  if(!session)throw Error('Open the SQL Server data source first.');
  const document=await vscode.workspace.openTextDocument({language:'sql',content:'SELECT 1;\n'});
  sqlServerConsoles.set(document.uri.toString(),session.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 command('rocketbrain.sqlServer.openDefaultQuery',target=>openScopedDefaultQuery(
  'sqlserver',target,sqlServerAdapter,()=>sqlServerAdapter.session(),'SELECT 1;\n',sqlServerConsoles));
 async function runSqlServerConsole(editor){
  const connectionId=editor&&sqlServerConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const session=sqlServerAdapter.session();
  if(session?.connectionId!==connectionId)throw Error('The SQL Server connection changed. Open a new query console.');
  const started=performance.now();
  const report=await sqlServerAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:sqlServerAdapter.list().find(row=>
   row.id===session.profileId)?.profile.name||'Microsoft SQL Server',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachSqlServerQueryRunner?.(runSqlServerConsole);
 command('rocketbrain.sqlServer.run',async()=>{
  const answer=await runSqlServerConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a SQL Server query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.connections.oraclePickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select a Local Oracle JDBC Driver JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local Oracle JDBC JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.oracle.openSaved',async target=>{
  trusted();
  const row=oracleAdapter.list().find(item=>item.id===target?.profileId&&item.revision===target.revision);
  if(!row)throw Error('The Oracle data source changed. Reopen Database Explorer.');
  const password=await vscode.window.showInputBox({title:'Oracle Password · '+row.profile.name,
   password:true,ignoreFocusOut:true,prompt:'Enter the password for this connection. It is not saved.'});
  if(password===undefined)return;
  return oracleAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.oracle.disconnect',()=>{trusted();oracleAdapter.closeSaved();});
 command('rocketbrain.oracle.newQuery',async()=>{
  trusted();
  const opened=oracleAdapter.active();
  if(!opened)throw Error('Open the Oracle data source first.');
  const content=oracleQueryContent(opened);
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  oracleConsoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  void vscode.window.showInformationMessage?.(
   'Oracle limited read-only console: one simple SELECT from an observed ordinary table; up to 500 rows.');
  return document.uri.toString();
 });
 command('rocketbrain.oracle.openDefaultQuery',target=>openScopedDefaultQuery(
  'oracle',target,oracleAdapter,()=>oracleAdapter.active(),
  oracleQueryContent,oracleConsoles));
 async function runOracleConsole(editor){
  const connectionId=editor&&oracleConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=oracleAdapter.active();
  if(opened?.connectionId!==connectionId)throw Error('The Oracle connection changed. Open a new query console.');
  const started=performance.now();
  const report=await oracleAdapter.querySaved({connectionId,sql});
  if(typeof database.publishJdbcResult!=='function')throw Error('The database result panel is unavailable.');
  const result=await database.publishJdbcResult({sql,source:oracleAdapter.list().find(row=>
   row.id===opened.id)?.profile.name||'Oracle',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachOracleQueryRunner?.(runOracleConsole);
 command('rocketbrain.h2.openSaved',async target=>{
  trusted();
  const row=h2Adapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The H2 data source changed. Reopen Database Explorer.');
  const password=await vscode.window.showInputBox({title:'H2 Password · '+row.profile.name,
   password:true,ignoreFocusOut:true,prompt:'Enter the password or leave it empty. It is not saved.'});
  if(password===undefined)return;
  return h2Adapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.h2.disconnect',()=>{trusted();h2Adapter.closeSaved();});
 command('rocketbrain.h2.newQuery',async()=>{
  trusted();
  const opened=h2Adapter.session();
  if(!opened)throw Error('Open the H2 data source first.');
  const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
  const candidate=(opened.objects||[]).map(object=>
   `SELECT * FROM ${object.schema?quote(object.schema)+'.':''}${quote(object.name)};`).find(sql=>{
    try {validateH2Select(sql,opened.objects);return true;}catch{return false;}
   });
  const content=candidate?candidate+'\n':'-- Choose an observed ordinary H2 table and enter one simple SELECT.\n';
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  h2Consoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 async function runH2Console(editor){
  const connectionId=editor&&h2Consoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=h2Adapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The H2 connection changed. Open a new query console.');
  const started=performance.now();
  const report=await h2Adapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:h2Adapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'H2',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachH2QueryRunner?.(runH2Console);
 command('rocketbrain.h2.run',async()=>{
  const answer=await runH2Console(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a H2 query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.h2.openObject',async target=>{
  trusted();
  const request=h2Adapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.hsqldb.openSaved',async target=>{
  trusted();
  const row=hsqldbAdapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The HSQLDB data source changed. Reopen Database Explorer.');
  const password=await vscode.window.showInputBox({title:'HSQLDB Password · '+row.profile.name,
   password:true,ignoreFocusOut:true,prompt:'Enter the password or leave it empty. It is not saved.'});
  if(password===undefined)return;
  return hsqldbAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.hsqldb.disconnect',()=>{trusted();hsqldbAdapter.closeSaved();});
 command('rocketbrain.hsqldb.newQuery',async()=>{
  trusted();
  const opened=hsqldbAdapter.session();
  if(!opened)throw Error('Open the HSQLDB data source first.');
  const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
  const candidate=(opened.objects||[]).map(object=>
   `SELECT * FROM ${object.schema?quote(object.schema)+'.':''}${quote(object.name)};`).find(sql=>{
    try {validateHSQLDBSelect(sql,opened.objects);return true;}catch{return false;}
   });
  const content=candidate?candidate+'\n':'-- Choose an observed ordinary HSQLDB table and enter one simple SELECT.\n';
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  hsqldbConsoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 async function runHSQLDBConsole(editor){
  const connectionId=editor&&hsqldbConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=hsqldbAdapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The HSQLDB connection changed. Open a new query console.');
  const started=performance.now();
  const report=await hsqldbAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:hsqldbAdapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'HSQLDB',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachHSQLDBQueryRunner?.(runHSQLDBConsole);
 command('rocketbrain.hsqldb.run',async()=>{
  const answer=await runHSQLDBConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open an HSQLDB query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.hsqldb.openObject',async target=>{
  trusted();
  const request=hsqldbAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.derby.openSaved',async target=>{
  trusted();
  const row=derbyAdapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The Derby data source changed. Reopen Database Explorer.');
  const password=await vscode.window.showInputBox({title:'Derby Password · '+row.profile.name,
   password:true,ignoreFocusOut:true,prompt:'Enter the password or leave it empty. It is not saved.'});
  if(password===undefined)return;
  return derbyAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.derby.disconnect',()=>{trusted();return derbyAdapter.closeSaved();});
 command('rocketbrain.derby.newQuery',async()=>{
  trusted();
  const opened=derbyAdapter.session();
  if(!opened)throw Error('Open the Derby data source first.');
  const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
  const candidate=(opened.objects||[]).map(object=>
   `SELECT * FROM ${object.schema?quote(object.schema)+'.':''}${quote(object.name)};`)[0];
  const content=candidate?candidate+'\n':'-- Enter one read-only Apache Derby SELECT.\n';
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  derbyConsoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 async function runDerbyConsole(editor){
  const connectionId=editor&&derbyConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=derbyAdapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The Derby connection changed. Open a new query console.');
  const started=performance.now();
  const report=await derbyAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:derbyAdapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'Derby',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachDerbyQueryRunner?.(runDerbyConsole);
 command('rocketbrain.derby.run',async()=>{
  const answer=await runDerbyConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a Derby query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.derby.openObject',async target=>{
  trusted();
  const request=derbyAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.cockroach.openSaved',async target=>{
  trusted();
  const row=cockroachAdapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The CockroachDB data source changed. Reopen Database Explorer.');
  const password=row.profile.authMode==='no-auth'?'':await vscode.window.showInputBox({
   title:'CockroachDB Password · '+row.profile.name,password:true,ignoreFocusOut:true,
   prompt:'Enter the password or leave it empty. It is not saved.'});
  if(password===undefined)return;
  return cockroachAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.cockroach.disconnect',()=>{trusted();return cockroachAdapter.closeSaved();});
 command('rocketbrain.cockroach.newQuery',async()=>{
  trusted();
  const opened=cockroachAdapter.session();
  if(!opened)throw Error('Open the CockroachDB data source first.');
  const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
  const candidate=(opened.objects||[]).map(object=>
   `SELECT * FROM ${object.schema?quote(object.schema)+'.':''}${quote(object.name)};`)[0];
  const content=candidate?candidate+'\n':'-- Enter one read-only CockroachDB SELECT.\n';
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  cockroachConsoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 async function runCockroachConsole(editor){
  const connectionId=editor&&cockroachConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=cockroachAdapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The CockroachDB connection changed. Open a new query console.');
  const started=performance.now();
  const report=await cockroachAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:cockroachAdapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'CockroachDB',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachCockroachQueryRunner?.(runCockroachConsole);
 command('rocketbrain.cockroach.run',async()=>{
  const answer=await runCockroachConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a CockroachDB query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.cockroach.openObject',async target=>{
  trusted();
  const request=cockroachAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.dynamodbLocal.openSaved',async target=>{
  trusted();
  const row=dynamoDbLocalAdapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The DynamoDB Local source changed. Reopen Database Explorer.');
  return dynamoDbLocalAdapter.openSaved({id:row.id,revision:row.revision});
 });
 command('rocketbrain.dynamodbLocal.disconnect',()=>{trusted();return dynamoDbLocalAdapter.closeSaved();});
 command('rocketbrain.dynamodbLocal.newQuery',async()=>{
  trusted();
  const opened=dynamoDbLocalAdapter.session();
  if(!opened)throw Error('Open the DynamoDB Local source first.');
  const candidate=opened.tables[0];
  const content=candidate?`SELECT * FROM "${candidate}";\n`:
   '-- Create a table in DynamoDB Local, reconnect, and enter one PartiQL SELECT.\n';
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  dynamoDbLocalConsoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 async function runDynamoDbLocalConsole(editor){
  const connectionId=editor&&dynamoDbLocalConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=dynamoDbLocalAdapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The DynamoDB Local connection changed. Open a new console.');
  const started=performance.now();
  const report=await dynamoDbLocalAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:dynamoDbLocalAdapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'DynamoDB Local',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachDynamoDbLocalQueryRunner?.(runDynamoDbLocalConsole);
 command('rocketbrain.dynamodbLocal.run',async()=>{
  const answer=await runDynamoDbLocalConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a DynamoDB Local query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.dynamodbLocal.openObject',async target=>{
  trusted();
  const request=dynamoDbLocalAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.firebird.openSaved',async target=>{
  trusted();
  const row=firebirdAdapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The Firebird data source changed. Reopen Database Explorer.');
  const password=await vscode.window.showInputBox({title:'Firebird Password · '+row.profile.name,
   password:true,ignoreFocusOut:true,prompt:'Enter the password for this connection. It is not saved.'});
  if(password===undefined)return;
  return firebirdAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.firebird.disconnect',()=>{trusted();return firebirdAdapter.closeSaved();});
 command('rocketbrain.firebird.newQuery',async()=>{
  trusted();
  const opened=firebirdAdapter.session();
  if(!opened)throw Error('Open the Firebird data source first.');
  const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
  const candidate=(opened.objects||[]).map(object=>
   `SELECT * FROM ${object.schema?quote(object.schema)+'.':''}${quote(object.name)};`)[0];
  const content=candidate?candidate+'\n':'-- Enter one simple Firebird SELECT. Use a least-privilege database account.\n';
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  firebirdConsoles.set(document.uri.toString(),opened.connectionId);
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 async function runFirebirdConsole(editor){
  const connectionId=editor&&firebirdConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=firebirdAdapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The Firebird connection changed. Open a new query console.');
  const started=performance.now();
  const report=await firebirdAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:firebirdAdapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'Firebird',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachFirebirdQueryRunner?.(runFirebirdConsole);
 command('rocketbrain.firebird.run',async()=>{
  const answer=await runFirebirdConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a Firebird query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.firebird.openObject',async target=>{
  trusted();
  const request=firebirdAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.clickhouse.openSaved',async target=>{
  trusted();
  const row=clickhouseAdapter.list().find(item=>item.id===target?.profileId&&
   item.revision===(target.revision||target.profileRevision));
  if(!row)throw Error('The ClickHouse data source changed. Reopen Database Explorer.');
  const password=row.profile.authMode==='no-auth'?'':await vscode.window.showInputBox({
    title:'ClickHouse Password · '+row.profile.name,
    password:true,ignoreFocusOut:true,prompt:'Enter the password for this connection. It is not saved; leave empty for no password.'});
  if(password===undefined)return;
  return clickhouseAdapter.openSaved({id:row.id,revision:row.revision,password});
 });
 command('rocketbrain.clickhouse.disconnect',()=>{trusted();return clickhouseAdapter.closeSaved();});
 command('rocketbrain.clickhouse.newQuery',async()=>{
  trusted();
  const opened=clickhouseAdapter.session();
  if(!opened)throw Error('Open the ClickHouse data source first.');
  const content=clickhouseQueryContent(opened);
  const document=await vscode.workspace.openTextDocument({language:'sql',content});
  clickhouseConsoles.set(document.uri.toString(),opened.connectionId);
  clickhouseNavigationBindings.set(document.uri.toString(),{profileId:opened.profileId,
   revision:opened.revision,connectionId:opened.connectionId});
  await vscode.window.showTextDocument(document);
  return document.uri.toString();
 });
 command('rocketbrain.clickhouse.openDefaultQuery',target=>openScopedDefaultQuery(
  'clickhouse',target,clickhouseAdapter,()=>clickhouseAdapter.session(),
  clickhouseQueryContent,clickhouseConsoles,(document,binding)=>
   clickhouseNavigationBindings.set(document.uri.toString(),binding)));
 async function runClickHouseConsole(editor){
  const connectionId=editor&&clickhouseConsoles.get(editor.document.uri.toString());
  if(!connectionId)return {handled:false};
  trusted();
  const sql=editor.selection?.isEmpty===false?editor.document.getText(editor.selection):editor.document.getText();
  const opened=clickhouseAdapter.session();
  if(opened?.connectionId!==connectionId)throw Error('The ClickHouse connection changed. Open a new query console.');
  const started=performance.now();
  const report=await clickhouseAdapter.querySaved({connectionId,sql});
  const result=await database.publishJdbcResult?.({sql,source:clickhouseAdapter.list().find(row=>
   row.id===opened.profileId)?.profile.name||'ClickHouse',
   report:{...report,durationMs:performance.now()-started},editor});
  return {handled:true,result};
 }
 database.attachClickHouseQueryRunner?.(runClickHouseConsole);
 command('rocketbrain.clickhouse.run',async()=>{
  const answer=await runClickHouseConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open a ClickHouse query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.clickhouse.openObject',async target=>{
  trusted();
  const request=clickhouseAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.oracle.run',async()=>{
  const answer=await runOracleConsole(vscode.window.activeTextEditor);
  if(!answer.handled)throw Error('Open an Oracle query console from Database Explorer first.');
  return answer.result;
 });
 command('rocketbrain.oracle.openObject',async target=>{
  trusted();
  const request=oracleAdapter.objectRequest(target?.objectTarget||target);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 });
 command('rocketbrain.sqlite.openSaved',async target=>{
  trusted();
  const row=sqliteAdapter?.list().find(item=>item.id===target?.profileId&&item.revision===target.revision);
  if(!row)throw Error('The SQLite data source changed. Reopen Database Explorer.');
  const source=await sqlite.open(row.profile.file);
  database.refreshDatabaseExplorer?.();
  return source;
 });
 command('rocketbrain.duckdb.openSavedQuery',async target=>{
  trusted();
  const row=duckDbAdapter?.list().find(item=>item.id===target?.profileId&&item.revision===target.revision);
  if(!row)throw Error('The DuckDB data source changed. Reopen Data Sources and Drivers.');
  const opened=await duckdb.open(row.profile.client,row.profile.file);
  const latest=duckDbAdapter?.list().find(item=>item.id===row.id&&item.revision===row.revision);
  if(!latest||latest.profile.client!==row.profile.client||latest.profile.file!==row.profile.file||
   latest.profile.name!==row.profile.name){
   duckdb.closeIfSession?.(opened.sessionToken);
   throw Error('The DuckDB data source changed while opening. Reopen Data Sources and Drivers.');
  }
  duckdb.bindSavedProfile({profileId:row.id,revision:row.revision,name:row.profile.name,
   profileClient:row.profile.client,profileFile:row.profile.file},opened);
  events.fire();database.refreshDatabaseExplorer?.();
  return vscode.commands.executeCommand('rocketbrain.duckdb.newQuery');
 });
 command('rocketbrain.duckdb.openSavedObject',async target=>{
  trusted();
  const request=await duckDbObjectTableRequest({adapter:duckDbAdapter,duckdb,target});
  if(database.openReadOnlyTableData)return database.openReadOnlyTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,
   report:{...report,columns:report.columns.map(name=>({name}))}});
 });
 command('rocketbrain.sqlite.openSavedObject',async target=>{
  trusted();
  const request=await sqliteObjectTableRequest({adapter:sqliteAdapter,sqlite,target,
   editCell:sqlite.editing?.editFromGrid});
  if(database.openReadOnlyTableData)return database.openReadOnlyTableData(request);
  const detail=await sqlite.describe(request.table);
  const document=await vscode.workspace.openTextDocument(vscode.Uri.parse(detail.schemaUri));
  await vscode.window.showTextDocument(document,{preview:true,viewColumn:vscode.ViewColumn.Beside});
  return detail;
 });
 command('rocketbrain.connections.add',engine=>desktop?
  vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',{startAdd:true,engine}):openEditor());
 command('rocketbrain.connections.edit',async value=>{
  if(!desktop)return openEditor(value);
  const id=(typeof value==='string'?value:value?.profileId)||
   database.selectedDatabaseExplorerItem?.()?.profileId||database.selectedDatabaseProfileId?.();
  return vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
   id?{selectedId:id}:{});
 });
 command('rocketbrain.connections.refresh',()=>events.fire());
 command('rocketbrain.connections.duplicate',async value=>{
  trusted();
  const selected=await choose(value);
  if(!selected)return;
  const copy=await manager.duplicate({id:selected.id,revision:selected.revision});
  return openEditor(copy.id);
 });
 command('rocketbrain.connections.connect',async value=>{if(!await reviewConnectionTrust())return;trusted();const r=await choose(value);if(!r)return;const credentials=await pass(r);if(!credentials)return;return manager.connect({id:r.id,...credentials});});
 command('rocketbrain.connections.openDedicatedConsole',async value=>{
  if(!await reviewConnectionTrust())return;
  trusted();
  const requestedId=typeof value==='string'?value:value?.profileId;
  const focused=database.selectedDatabaseExplorerItem?.();
  const oracleId=requestedId||focused?.kind==='oracle-profile'&&focused.profileId;
  const oracleRow=oracleAdapter.list().find(row=>row.id===oracleId);
  if(oracleRow){
   if(oracleAdapter.active()?.id!==oracleRow.id||oracleAdapter.active()?.revision!==oracleRow.revision)
    await vscode.commands.executeCommand('rocketbrain.oracle.openSaved',
     {profileId:oracleRow.id,revision:oracleRow.revision});
   if(oracleAdapter.active()?.id===oracleRow.id&&oracleAdapter.active()?.revision===oracleRow.revision)
    return vscode.commands.executeCommand('rocketbrain.oracle.newQuery');
   return;
  }
  const h2Id=requestedId||focused?.kind==='h2-profile'&&focused.profileId;
  const h2Row=h2Adapter.list().find(row=>row.id===h2Id);
  if(h2Row){
   if(h2Adapter.session()?.profileId!==h2Row.id||h2Adapter.session()?.revision!==h2Row.revision)
    await vscode.commands.executeCommand('rocketbrain.h2.openSaved',
     {profileId:h2Row.id,revision:h2Row.revision});
   if(h2Adapter.session()?.profileId===h2Row.id&&h2Adapter.session()?.revision===h2Row.revision)
    return vscode.commands.executeCommand('rocketbrain.h2.newQuery');
   return;
  }
  const hsqldbId=requestedId||focused?.kind==='hsqldb-profile'&&focused.profileId;
  const hsqldbRow=hsqldbAdapter.list().find(row=>row.id===hsqldbId);
  if(hsqldbRow){
   if(hsqldbAdapter.session()?.profileId!==hsqldbRow.id||hsqldbAdapter.session()?.revision!==hsqldbRow.revision)
    await vscode.commands.executeCommand('rocketbrain.hsqldb.openSaved',
     {profileId:hsqldbRow.id,revision:hsqldbRow.revision});
   if(hsqldbAdapter.session()?.profileId===hsqldbRow.id&&hsqldbAdapter.session()?.revision===hsqldbRow.revision)
    return vscode.commands.executeCommand('rocketbrain.hsqldb.newQuery');
   return;
  }
  const derbyId=requestedId||focused?.kind==='derby-profile'&&focused.profileId;
  const derbyRow=derbyAdapter.list().find(row=>row.id===derbyId);
  if(derbyRow){
   if(derbyAdapter.session()?.profileId!==derbyRow.id||derbyAdapter.session()?.revision!==derbyRow.revision)
    await vscode.commands.executeCommand('rocketbrain.derby.openSaved',
     {profileId:derbyRow.id,revision:derbyRow.revision});
   if(derbyAdapter.session()?.profileId===derbyRow.id&&derbyAdapter.session()?.revision===derbyRow.revision)
    return vscode.commands.executeCommand('rocketbrain.derby.newQuery');
   return;
  }
  const cockroachId=requestedId||focused?.kind==='cockroach-profile'&&focused.profileId;
  const cockroachRow=cockroachAdapter.list().find(row=>row.id===cockroachId);
  if(cockroachRow){
   if(cockroachAdapter.session()?.profileId!==cockroachRow.id||cockroachAdapter.session()?.revision!==cockroachRow.revision)
    await vscode.commands.executeCommand('rocketbrain.cockroach.openSaved',
     {profileId:cockroachRow.id,revision:cockroachRow.revision});
   if(cockroachAdapter.session()?.profileId===cockroachRow.id&&cockroachAdapter.session()?.revision===cockroachRow.revision)
    return vscode.commands.executeCommand('rocketbrain.cockroach.newQuery');
   return;
  }
  const firebirdId=requestedId||focused?.kind==='firebird-profile'&&focused.profileId;
  const firebirdRow=firebirdAdapter.list().find(row=>row.id===firebirdId);
  if(firebirdRow){
   if(firebirdAdapter.session()?.profileId!==firebirdRow.id||firebirdAdapter.session()?.revision!==firebirdRow.revision)
    await vscode.commands.executeCommand('rocketbrain.firebird.openSaved',
     {profileId:firebirdRow.id,revision:firebirdRow.revision});
   if(firebirdAdapter.session()?.profileId===firebirdRow.id&&firebirdAdapter.session()?.revision===firebirdRow.revision)
    return vscode.commands.executeCommand('rocketbrain.firebird.newQuery');
   return;
  }
  const clickhouseId=requestedId||focused?.kind==='clickhouse-profile'&&focused.profileId;
  const clickhouseRow=clickhouseAdapter.list().find(row=>row.id===clickhouseId);
  if(clickhouseRow){
   if(clickhouseAdapter.session()?.profileId!==clickhouseRow.id||clickhouseAdapter.session()?.revision!==clickhouseRow.revision)
    await vscode.commands.executeCommand('rocketbrain.clickhouse.openSaved',
     {profileId:clickhouseRow.id,revision:clickhouseRow.revision});
   if(clickhouseAdapter.session()?.profileId===clickhouseRow.id&&clickhouseAdapter.session()?.revision===clickhouseRow.revision)
    return vscode.commands.executeCommand('rocketbrain.clickhouse.newQuery');
   return;
  }
  const dynamoDbLocalId=requestedId||focused?.kind==='dynamodb-local-profile'&&focused.profileId;
  const dynamoDbLocalRow=dynamoDbLocalAdapter.list().find(row=>row.id===dynamoDbLocalId);
  if(dynamoDbLocalRow){
   if(dynamoDbLocalAdapter.session()?.profileId!==dynamoDbLocalRow.id||
    dynamoDbLocalAdapter.session()?.revision!==dynamoDbLocalRow.revision)
    await vscode.commands.executeCommand('rocketbrain.dynamodbLocal.openSaved',
     {profileId:dynamoDbLocalRow.id,revision:dynamoDbLocalRow.revision});
   if(dynamoDbLocalAdapter.session()?.profileId===dynamoDbLocalRow.id)
    return vscode.commands.executeCommand('rocketbrain.dynamodbLocal.newQuery');
   return;
  }
  if(requestedId&&!manager.list().some(row=>row.id===requestedId)){
   const other=[jdbc?.dialogAdapter,sqliteAdapter,duckDbAdapter,sqlServerAdapter,oracleAdapter,h2Adapter,hsqldbAdapter,derbyAdapter,cockroachAdapter,firebirdAdapter,clickhouseAdapter,dynamoDbLocalAdapter]
    .some(adapter=>adapter?.list().some(row=>row.id===requestedId));
   throw Error(other?'Dedicated SQL consoles are not available for this data source.':
    'This connection profile no longer exists.');
  }
  if(!requestedId&&unsupportedConsoleSource(database.selectedDatabaseExplorerItem?.()))
   throw Error('Dedicated SQL consoles are not available for this data source.');
  if(!manager.list().length)throw Error('Save a MySQL or MariaDB data source before opening a dedicated SQL console.');
  const selected=await choose(value);
  if(!selected)return;
  if (desktop && getMode()==='datagrip' && !value?.fileUri) {
   return vscode.commands.executeCommand('rocketbrain.db.files.newConsole',{profileId:selected.id});
  }
  const credentials=await pass(selected);
  if(!credentials)return;
  return manager.openDedicatedConsole({id:selected.id,revision:selected.revision,...credentials,
   ...(value?.fileUri && {fileUri:value.fileUri}), ...(value?.right === true && {right:true}),
   ...(value?.preview === true && {preview:true})});
 });
 command('rocketbrain.connections.revealSession',async value=>{
  trusted();
  const target=await chooseSession(value);
  if(target)return database.revealProfileSession(target);
 });
 command('rocketbrain.connections.inspectSessionCatalog',async value=>{
  trusted();
  const target=await chooseSession(value);
  if(!target)return;
  const details=await database.inspectProfileSessionCatalog(target);
  trusted();
  showCatalog ||= registerProfileCatalogViewer(vscode,subscriptions);
  return showCatalog(details);
 });
 command('rocketbrain.connections.closeSession',async value=>{
  trusted();
  const target=await chooseSession(value);
  if(!target)return;
  return database.closeProfileSession(target,async risk=>{
   const impact=[];
   if(risk.inTransaction)impact.push('Uncommitted work will be rolled back.');
   if(risk.outcomeUnknown)impact.push('An interrupted write may already have committed. Closing cannot resolve its outcome.');
   if(risk.editorCount>1)impact.push('All '+risk.editorCount+' linked editors will lose this session.');
   const result=await vscode.window.showWarningMessage(impact.join(' '),{modal:true},'Close Profile Session');
   return result==='Close Profile Session';
  });
 });
 command('rocketbrain.clickhouse.openProjection',async target=>{
  trusted();
  const definition=await clickhouseAdapter.projectionDefinition(target?.projectionTarget||target);
  const {id,uri}=projectionDocument(definition,target?.projectionName);
  try{
   const document=await vscode.workspace.openTextDocument(uri);
   await vscode.window.showTextDocument(document,{preview:false});
   return uri.toString();
  }catch(error){clickhouseProjectionDocuments.delete(id);throw error;}
 });
 command('rocketbrain.connections.test',async value=>{if(!await reviewConnectionTrust())return;trusted();const r=await choose(value);if(!r)return;const credentials=await pass(r);if(!credentials)return;const result=await manager.test({profile:r.profile,...credentials});await vscode.window.showInformationMessage('Verified '+result.database+' · '+result.serverVersion+(result.tls?' · TLS':'')+(result.transport?' · '+transportLabel(result.transport):''));return result;});
 command('rocketbrain.connections.reviewTlsTrust',async value=>{
  trusted();const row=await choose(value);if(!row)return;
  const credentials=await pass(row);if(!credentials)return;
  const request={id:row.id,revision:row.revision,...credentials};
  const review=await manager.reviewTlsTrust(request);
  const describe=evidence=>['DNS name '+evidence.hostname,'Server SHA-256 '+evidence.leafSha256,
   'Issuer SHA-256 '+(evidence.issuerSha256||'unavailable'),'Loaded CA SHA-256 '+(evidence.caMaterialSha256||'system trust'),
   'Valid from '+evidence.notBefore,'Expires '+evidence.notAfter,evidence.protocol].join('\n');
  const detail=[review.previous?'Last saved observation\n'+describe(review.previous):'No earlier verified TLS observation is saved.',
   'Verified now\n'+describe(review.current),review.hasBaseline?(review.changes.length?
    'Changed '+review.changes.join(', '):'No changes observed.'):'This reconnect will record the first verified observation.'].join('\n\n');
  const approval='Reconnect With This TLS Identity';
  if(await vscode.window.showInformationMessage('Review TLS trust for '+review.profile,{modal:true,detail},approval)!==approval)return;
  const openBaoToken=usesOpenBao(row.profile)?await promptOpenBaoToken(vscode,row.profile):undefined;
  if(usesOpenBao(row.profile)&&openBaoToken===undefined)return;
  const result=await manager.reconnectReviewedTlsTrust({...request,openBaoToken,reviewId:review.reviewId,approved:true});
  if(!result.observationSaved)void vscode.window.showWarningMessage('Connected with reviewed TLS. The new observation could not be saved.');
  return result;
 });
 command('rocketbrain.connections.disconnect',()=>manager.disconnect());
 command('rocketbrain.connections.expireSessionPassword',id=>manager.expireSessionPassword(id));
 command('rocketbrain.connections.selectSchema',async value=>{
  trusted();const r=await choose(value);if(!r)return;
  const credentials=await pass(r);if(!credentials)return;
  const schemas=await manager.schemas({id:r.id,...credentials});
  const database=await vscode.window.showQuickPick(schemas,{title:'Select schema for this connection'});
  if(!database)return;
  const openBaoToken=usesOpenBao(r.profile)?await promptOpenBaoToken(vscode,r.profile):undefined;
  if(usesOpenBao(r.profile)&&openBaoToken===undefined)return;
  return manager.connect({id:r.id,...credentials,openBaoToken,database});
 });
 command('rocketbrain.connections.remove',async value=>{trusted();const r=await choose(value);if(!r)return;if(await vscode.window.showWarningMessage('Remove '+r.profile.name+' and its saved password? An active connection will be disconnected.',{modal:true},'Remove connection')!=='Remove connection')return;return manager.remove({id:r.id,expectedRevision:r.revision,disconnect:true});});
 command('rocketbrain.connections.export',async()=>{trusted();const content=manager.exportProfiles(),uri=await vscode.window.showSaveDialog({title:'Export credential-free profiles',filters:{JSON:['json']}});if(uri)await vscode.workspace.fs.writeFile(uri,Buffer.from(JSON.stringify(content,null,2)+'\n'));return{profiles:content.profiles.length,credentialsIncluded:false};});
 command('rocketbrain.connections.import',async()=>{
  trusted();
  const uris=await vscode.window.showOpenDialog({title:'Import credential-free profiles',canSelectMany:false,filters:{JSON:['json']}});
  if(!uris?.length)return;
  const buffer=await vscode.workspace.fs.readFile(uris[0]);
  if(buffer.byteLength>256*1024)throw Error('The profile file exceeds 256 KiB.');
  const content=JSON.parse(Buffer.from(buffer).toString('utf8')), review=manager.reviewProfileImport(content);
  let strategy='rename';
  if(review.conflicts){
   const names=review.rows.filter(item=>item.conflicts).slice(0,8).map(item=>item.name).join(', ');
   const chosen=await vscode.window.showQuickPick([
    { label:'Import as copies', description:'Give each conflicting profile a unique name', strategy:'rename' },
    { label:'Skip conflicting names', description:'Import the profiles with available names', strategy:'skip' }
   ],{title:review.conflicts+' conflicting profile names',placeHolder:names});
   if(!chosen)return;
   strategy=chosen.strategy;
  }
  const result=await manager.importProfiles(content,{review,strategy});
  void vscode.window.showInformationMessage(`${result.imported} imported · ${result.renamed} renamed · ${result.skipped} skipped`);
  return result;
 });
  if(database.onDidChangeProfileSessions){
   let sessionProfileIds=new Set(listSessions().map(row=>row.profileId));
   subscriptions.push(database.onDidChangeProfileSessions(()=>{
    const next=new Set(listSessions().map(row=>row.profileId));
    const activeId=database.activeConnectionProfile()?.id;
    for(const id of sessionProfileIds)if(!next.has(id)&&id!==activeId)manager.expireSessionPassword(id);
    sessionProfileIds=next;
    events.fire();
   }));
  }
  let activeProfileId=database.activeConnectionProfile()?.id;
  subscriptions.push(manager.onDidChange(publishProfiles),database.onDidChangeDatabase(()=>{
   const nextProfileId=database.activeConnectionProfile()?.id;
   if(activeProfileId&&activeProfileId!==nextProfileId&&
    !listSessions().some(row=>row.profileId===activeProfileId))manager.expireSessionPassword(activeProfileId);
   activeProfileId=nextProfileId;
   events.fire();
  }));
 let captureSource, revealSource;
 if (desktop) {
  const view = vscode.window.createTreeView('rocketbrain.connections', { treeDataProvider: tree });
  function selectedSource() {
   const node = view.activeItem;
   return view.visible && node?.kind === 'profile' ? node.profileId : database.selectedDatabaseProfileId?.();
  }
  function selectedDialogSource() {
   const focused=database.selectedDatabaseExplorerItem?.();
   if(vscode.workspace.isTrusted&&focused?.sourceId&&
     jdbc?.dialogSourceAdapter?.list().some(row=>row.id===focused.sourceId))
    return focused.sourceId;
   if(focused?.kind==='h2-profile'&&h2Adapter.list().some(row=>row.id===focused.profileId))
    return focused.profileId;
   if(focused?.kind==='hsqldb-profile'&&hsqldbAdapter.list().some(row=>row.id===focused.profileId))
    return focused.profileId;
   if(focused?.kind==='derby-profile'&&derbyAdapter.list().some(row=>row.id===focused.profileId))
     return focused.profileId;
   if(focused?.kind==='cockroach-profile'&&cockroachAdapter.list().some(row=>row.id===focused.profileId))
    return focused.profileId;
   if(focused?.kind==='firebird-profile'&&firebirdAdapter.list().some(row=>row.id===focused.profileId))
    return focused.profileId;
   if(focused?.kind==='clickhouse-profile'&&clickhouseAdapter.list().some(row=>row.id===focused.profileId))
    return focused.profileId;
   if(focused?.kind==='dynamodb-local-profile'&&dynamoDbLocalAdapter.list().some(row=>row.id===focused.profileId))
    return focused.profileId;
   return selectedSource();
  }
  captureSource = () => {
   const own = view.visible && view.activeItem?.kind === 'profile' ? view.activeItem : undefined;
   const item = own || database.selectedDatabaseProfileItem?.();
   const profileId = item?.profileId;
   const row = manager.list().find(entry => entry.id === profileId);
   if (!row) return;
   return { profileId, schema: row.profile.database, assertCurrent() {
    trusted();
    const selected = own ? view.visible && view.activeItem?.id === item.id :
      database.selectedDatabaseProfileItem?.()?.id === item.id;
    if (!selected ||
        manager.list().find(entry => entry.id === profileId)?.revision !== row.revision) {
     throw Error('The focused connection changed. Open Generate again.');
    }
   } };
  };
  revealSource = async (profileId, sessionId, assertSource) => {
   trusted();
   assertSource();
   const profile = tree.getChildren().flatMap(group => tree.getChildren(group)).find(node => node.profileId === profileId);
   const target = sessionId ? profile && tree.getChildren(profile).find(node => node.sessionId === sessionId) : profile;
   if (!target) throw Error('This saved connection or query console is unavailable.');
   assertSource();
   if (!await database.revealDatabaseTreeItem?.(target)) {
    await view.reveal(target, { select: true, focus: true });
   }
  };
  function publishSelection() {
   void vscode.commands.executeCommand('setContext', 'rocketbrain.connections.sourceSelected', Boolean(selectedDialogSource()));
   void vscode.commands.executeCommand('setContext', 'rocketbrain.db.explorer.consoleSourceSelected',
    isConsoleSource(database.selectedDatabaseExplorerItem?.()));
   publishConsoleAvailability();
  }
  subscriptions.push(view, view.onDidChangeActiveItem(publishSelection), view.onDidChangeVisibility(publishSelection));
  if (database.onDidChangeDatabaseTreeSelection) {
   subscriptions.push(database.onDidChangeDatabaseTreeSelection(publishSelection));
  }
  command('rocketbrain.connections.copyReference', item => {
   trusted();
   const id = item === undefined ? selectedSource() : item?.kind === 'profile' ? item.profileId : undefined;
   const row = manager.list().find(entry => entry.id === id);
   if (row) return vscode.env.clipboard.writeText(row.profile.name);
  });
  command('rocketbrain.connections.openSelectedConsole', () => {
   const focused=database.selectedDatabaseExplorerItem?.();
   if(focused?.sourceId&&vscode.workspace.isTrusted)return (async()=>{
    if(jdbc?.dialogSourceAdapter?.active()?.id!==focused.sourceId){
     const catalog=await vscode.commands.executeCommand('rocketbrain.jdbc.openSource',
      {sourceId:focused.sourceId});
     if(!catalog)return;
    }
    return vscode.commands.executeCommand('rocketbrain.jdbc.newQuery');
   })();
   if(focused?.kind==='oracle-profile'&&vscode.workspace.isTrusted)
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
     {profileId:focused.profileId});
   if(focused?.kind==='h2-profile'&&vscode.workspace.isTrusted)
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
     {profileId:focused.profileId});
   if(focused?.kind==='hsqldb-profile'&&vscode.workspace.isTrusted)
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
     {profileId:focused.profileId});
   if(focused?.kind==='derby-profile'&&vscode.workspace.isTrusted)
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
     {profileId:focused.profileId});
   if(focused?.kind==='cockroach-profile'&&vscode.workspace.isTrusted)
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
     {profileId:focused.profileId});
   if(focused?.kind==='dynamodb-local-profile'&&vscode.workspace.isTrusted)
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
     {profileId:focused.profileId});
   if(focused?.kind==='sqlserver-profile'&&vscode.workspace.isTrusted)return (async()=>{
    if(sqlServerAdapter.session()?.profileId!==focused.profileId){
     await vscode.commands.executeCommand('rocketbrain.sqlServer.openSaved',
      {profileId:focused.profileId,revision:focused.profileRevision});
    }
    if(sqlServerAdapter.session()?.profileId===focused.profileId)
     return vscode.commands.executeCommand('rocketbrain.sqlServer.newQuery');
   })();
   const profileId = selectedSource();
   if (profileId && vscode.workspace.isTrusted) {
    if (getMode()==='datagrip') return vscode.commands.executeCommand('rocketbrain.db.files.openDefaultConsole',{profileId});
    const existing = listSessions().find(session => session.profileId === profileId && session.linkedEditors > 0);
    if (existing) return vscode.commands.executeCommand('rocketbrain.connections.revealSession', { profileId, sessionId: existing.id });
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole', profileId);
   }
  });
  command('rocketbrain.db.explorer.openSelectedDefaultConsole', () =>
   openSelectedExplorerDefaultConsole({
    selected:()=>database.selectedDatabaseExplorerItem?.(), mode:getMode,
    trusted:()=>vscode.workspace.isTrusted, manager, jdbc,
    sqlServer:sqlServerAdapter, oracle:oracleAdapter, clickhouse:clickhouseAdapter,
    execute:(id,...args)=>vscode.commands.executeCommand(id,...args)
   }));
  command('rocketbrain.connections.openFocusedDatabaseObject', () => {
   const focused = database.selectedDatabaseExplorerItem?.();
   if(focused?.kind==='oracle-object'&&focused.objectTarget)return vscode.commands.executeCommand(
    'rocketbrain.oracle.openObject',focused.objectTarget);
   if(focused?.kind==='h2-object'&&focused.objectTarget)return vscode.commands.executeCommand(
    'rocketbrain.h2.openObject',focused.objectTarget);
   if(focused?.kind==='hsqldb-object'&&focused.objectTarget)return vscode.commands.executeCommand(
    'rocketbrain.hsqldb.openObject',focused.objectTarget);
   if(focused?.kind==='derby-object'&&focused.objectTarget)return vscode.commands.executeCommand(
    'rocketbrain.derby.openObject',focused.objectTarget);
   if(focused?.kind==='cockroach-object'&&focused.objectTarget)return vscode.commands.executeCommand(
    'rocketbrain.cockroach.openObject',focused.objectTarget);
   if(focused?.kind==='h2-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='hsqldb-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='derby-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='cockroach-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='firebird-object')return vscode.commands.executeCommand(
    'rocketbrain.firebird.openObject',focused.objectTarget);
   if(focused?.kind==='clickhouse-object')return vscode.commands.executeCommand(
    'rocketbrain.clickhouse.openObject',focused.objectTarget);
   if(focused?.kind==='dynamodb-local-table')return vscode.commands.executeCommand(
    'rocketbrain.dynamodbLocal.openObject',focused.objectTarget);
   if(focused?.kind==='firebird-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='clickhouse-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='dynamodb-local-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='oracle-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.kind==='sqlserver-object')return vscode.commands.executeCommand(
    'rocketbrain.sqlServer.openObject',focused.objectTarget);
   if(focused?.kind==='sqlserver-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if(focused?.sourceId&&focused.kind==='jdbc-profile')return vscode.commands.executeCommand(
    'rocketbrain.connections.openSelectedConsole');
   if (focused?.kind === 'jdbc-object' &&
       ['rocketbrain.jdbcObjectTable', 'rocketbrain.jdbcObjectView'].includes(focused.contextValue) &&
       vscode.workspace.isTrusted) {
    return vscode.commands.executeCommand('rocketbrain.jdbc.openObjectData', focused);
   }
   if(focused?.kind==='sqlite-object')return vscode.commands.executeCommand('rocketbrain.sqlite.openSavedObject',focused.objectTarget);
   if(focused?.kind==='sqlite-profile')return (async()=>{
    const row=sqliteAdapter?.list().find(item=>item.id===focused.profileId&&item.revision===focused.profileRevision);
    if(!row)throw Error('The SQLite data source changed. Reopen Database Explorer.');
    if(!sqlite.source()||sqlite.file()!==row.profile.file)
     await vscode.commands.executeCommand('rocketbrain.sqlite.openSaved',{profileId:row.id,revision:row.revision});
    if(!sqlite.source()||sqlite.file()!==row.profile.file)throw Error('The SQLite snapshot did not open. Select the data source again.');
    return vscode.commands.executeCommand('rocketbrain.sqlite.newQuery');
   })();
   const profileId = selectedSource();
   return profileId ? vscode.commands.executeCommand('rocketbrain.connections.openSelectedConsole') :
    vscode.commands.executeCommand('rocketbrain.openSelectedTable');
  });
  command('rocketbrain.connections.disconnectSelectedSource', value => {
   const focused=value===undefined?database.selectedDatabaseExplorerItem?.():value;
   if(focused?.sourceId&&vscode.workspace.isTrusted&&
     jdbc?.dialogSourceAdapter?.active()?.id===focused.sourceId)return jdbc.dialogSourceAdapter.close();
   if(focused?.kind==='oracle-profile'&&vscode.workspace.isTrusted)return oracleAdapter.closeSaved();
   if(focused?.kind==='h2-profile'&&vscode.workspace.isTrusted)return h2Adapter.closeSaved();
   if(focused?.kind==='hsqldb-profile'&&vscode.workspace.isTrusted)return hsqldbAdapter.closeSaved();
   if(focused?.kind==='derby-profile'&&vscode.workspace.isTrusted)return derbyAdapter.closeSaved();
   if(focused?.kind==='cockroach-profile'&&vscode.workspace.isTrusted)return cockroachAdapter.closeSaved();
   if(focused?.kind==='firebird-profile'&&vscode.workspace.isTrusted)return firebirdAdapter.closeSaved();
   if(focused?.kind==='clickhouse-profile'&&vscode.workspace.isTrusted)return clickhouseAdapter.closeSaved();
   if(focused?.kind==='dynamodb-local-profile'&&vscode.workspace.isTrusted)return dynamoDbLocalAdapter.closeSaved();
   if(focused?.kind==='sqlserver-profile'&&vscode.workspace.isTrusted)return sqlServerAdapter.closeSaved();
   const profileId = value === undefined ? selectedSource() : value?.kind === 'profile' ? value.profileId : undefined;
   if (!profileId || !vscode.workspace.isTrusted) return;
   const selected = manager.list().find(row => row.id === profileId);
   if (!selected) return;
   return database.disconnectProfileSource(profileId, async risk => {
    const impact = [];
    if (risk.inTransaction) impact.push('Uncommitted work will be rolled back.');
    if (risk.outcomeUnknown) impact.push('An interrupted write may already have committed. Disconnecting cannot resolve its outcome.');
    if (risk.editorCount) impact.push(`${risk.editorCount} linked SQL editors will lose their sessions.`);
    const label = 'Disconnect Data Source';
    return await vscode.window.showWarningMessage(`Disconnect ${selected.profile.name}?`,
     { modal: true, detail: impact.join(' ') }, label) === label;
   }).then(result=>{if(result?.state==='disconnected'||result?.state==='already-disconnected')manager.expireSessionPassword(profileId);return result;});
  });
  command('rocketbrain.connections.editSelectedSource', value => {
   const profileId = value?.sourceId||(['h2-profile','hsqldb-profile','derby-profile','cockroach-profile','firebird-profile','clickhouse-profile','dynamodb-local-profile'].includes(value?.kind)?value.profileId:selectedDialogSource());
   if (profileId) return vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',{selectedId:profileId});
  });
  command('rocketbrain.connections.duplicateSelectedSource', value => {
   trusted();
   const profileId = value?.sourceId||(['h2-profile','hsqldb-profile','derby-profile','cockroach-profile','firebird-profile','clickhouse-profile','dynamodb-local-profile'].includes(value?.kind)?value.profileId:selectedDialogSource());
   if (!profileId) throw Error('Select a saved data source in Database Explorer.');
   return vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    {selectedId:profileId,startDuplicate:true});
  });
  command('rocketbrain.connections.createSourceConsole', () => {
   if(database.selectedDatabaseExplorerItem?.()?.sourceId||
     ['sqlserver-profile','h2-profile','hsqldb-profile','derby-profile','cockroach-profile','firebird-profile','clickhouse-profile','dynamodb-local-profile'].includes(database.selectedDatabaseExplorerItem?.()?.kind))
    return vscode.commands.executeCommand('rocketbrain.connections.openSelectedConsole');
   const profileId = selectedSource();
   if (profileId) return vscode.commands.executeCommand(getMode()==='datagrip' ?
    'rocketbrain.db.files.newConsole' : 'rocketbrain.connections.openDedicatedConsole', {profileId});
  });
  command('rocketbrain.connections.selectSourceConsole', async () => {
   trusted();
   const profileId = selectedSource();
   if (!profileId) return;
   if (getMode()==='datagrip') return vscode.commands.executeCommand('rocketbrain.db.files.pickSourceConsole',{profileId});
   const choices = listSessions().filter(session => session.profileId === profileId).map(session => ({
    label: 'SQL console ' + session.id.split('-').at(-1), description: sessionDescription(session), sessionId: session.id
   }));
   const picked = await vscode.window.showQuickPick([{ label: 'New Query Console' }, ...choices], { title: 'Query Consoles' });
   if (!picked) return;
   if (picked.sessionId) return vscode.commands.executeCommand('rocketbrain.connections.revealSession', { profileId, sessionId: picked.sessionId });
   return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole', profileId);
  });
  publishSelection();
 } else {
  subscriptions.push(vscode.window.registerTreeDataProvider('rocketbrain.connections', tree));
 }
 publishProfiles();
 const api={...manager,savedSourceCount,sqliteDialogAdapter:sqliteAdapter,duckDbDialogAdapter:duckDbAdapter,sqlServerDialogAdapter:sqlServerAdapter,
  localDbSetupAdapter:localDbAdapter,
  onDidChangeSources:events.event,
  releaseProviderConsoleBinding(uri){
   const provider=providerDefaultConsoleType(context,vscode,uri);
   const consoles={sqlserver:sqlServerConsoles,oracle:oracleConsoles,clickhouse:clickhouseConsoles}[provider];
   consoles?.delete(uri.toString());
  },
  attachSchemaCatalog(catalog){schemaCatalog=catalog;},
   oracleDialogAdapter:oracleAdapter,h2DialogAdapter:h2Adapter,hsqldbDialogAdapter:hsqldbAdapter,derbyDialogAdapter:derbyAdapter,cockroachDialogAdapter:cockroachAdapter,firebirdDialogAdapter:firebirdAdapter,clickhouseDialogAdapter:clickhouseAdapter,dynamoDbLocalDialogAdapter:dynamoDbLocalAdapter,
  openEditor,handle,chooseSchemaComparisonOrigin,captureSource,revealSource,
  closeEditor(id){editors.get(id)?.panel.dispose();},editors:()=>[...editors.keys()],tree,
  async dispose(){if(closed)return;closed=true;for(const {panel}of editors.values())panel.dispose();
   editors.clear();for(const session of dialogSessions.values())session.dispose();dialogSessions.clear();dialogAutoConsoles.clear();
   sqliteAdapter?.dispose();duckDbAdapter?.dispose();sqlServerAdapter.dispose();oracleAdapter.dispose();h2Adapter.dispose();hsqldbAdapter.dispose();await derbyAdapter.dispose();await cockroachAdapter.dispose();firebirdAdapter.dispose();clickhouseAdapter.dispose();dynamoDbLocalAdapter.dispose();await manager.dispose();
   clickhouseProjectionDocuments.clear();clickhouseNavigationBindings.clear();
   for(const s of subscriptions)s.dispose();events.dispose();}};context.subscriptions.push(api);return api;
}
module.exports={connectionHtml,registerConnectionProfiles,promptProfileCredentials,reviewAzureMysqlProfile};
