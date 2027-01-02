'use strict';
const {randomUUID,randomBytes}=require('node:crypto');
const {createConnectionProfiles,normalizeProfile,persistedProfileOnFailure,profileRequiresClientPassphrase,profileUsesJksTrust,profileRequiresSshCredential}=require('./connection-profiles');
const {createScopedConnectionProfiles}=require('./scoped-connection-profiles');
const {MysqlService}=require('./mysql');
const { usesOpenBao, normalizeOpenBao, reviewedEndpoint, inspectOpenBaoCa } = require('./openbao-credential');
const { usesAzureMysqlEntra } = require('./azure-mysql-entra');
const { transportLabel } = require('./local-transport');
const { createProfileTree, registerProfileCatalogViewer, sessionDescription } = require('./profile-session-view');
const { isSourceRow, rowSource } = require('./row-source');
const { createLiveConsoles } = require('./live/live-consoles');
const { createJdbcSources } = require('./live/jdbc-source');
const { createJdbcSearch } = require('./jdbc-search');
const { createSourceSearch } = require('./source-search');
const { createJdbcDocumentation } = require('./jdbc-documentation');
const { watchSourceContents } = require('./contents-focus');
const { firstDatabaseMatches } = require('../navigation-index');
const { createDataSourceDialogSession } = require('./data-source-dialog-session');
const { readSourceFile, readSourceUrl } = require('./data-source-url');
const { passwordNotes } = require('./password-notes');
const { openSavedSource } = require('./source-password-prompt');
const { parseDataSourceSnippet } = require('./datagrip-project-files');
const { createDataSourceTemplates } = require('./data-source-templates');
const { safeJdbcError } = require('./jdbc-safe-error');
const { providers, userJdbcEntryAvailable } = require('./data-source-provider-catalog');
const { createSqliteDialogAdapter } = require('./sqlite-dialog-adapter');
const { createDemoSqliteSource } = require('./demo-sqlite-source');
const { createDuckDbDialogAdapter } = require('./duckdb-dialog-adapter');
const { defaults: viewDefaults } = require('./explorer-view-options');
const { createDataSourceColors, createRowColors, rowHandles } = require('./data-source-colors');
const { createSourceStates } = require('./source-states');
const { setLevels } = require('./introspection-levels');
const { createDuckDbProfileTree } = require('./duckdb-profile-tree');
const { createSqlServerProfileTree, createOracleProfileTree, createH2ProfileTree, createHSQLDBProfileTree, createDerbyProfileTree, createCockroachProfileTree, createFirebirdProfileTree, createClickHouseProfileTree } = require('./engine-trees');
const { duckDbObjectTableRequest } = require('./duckdb-object-data');
const { createSqliteProfileTree } = require('./sqlite-profile-tree');
const { registerDdlSources } = require('./ddl-sources');
const { createSqlServerDialogAdapter } = require('./sqlserver-dialog-adapter');
const { createLocalDbSetupAdapter } = require('./localdb-setup');
const { createOracleDialogAdapter } = require('./oracle-dialog-adapter');
const { createH2DialogAdapter } = require('./h2-dialog-adapter');
const { createHSQLDBDialogAdapter } = require('./hsqldb-dialog-adapter');
const { createDerbyDialogAdapter } = require('./derby-dialog-adapter');
const { createCockroachDialogAdapter } = require('./cockroach-dialog-adapter');
const { createFirebirdDialogAdapter } = require('./firebird-dialog-adapter');
const { createClickHouseDialogAdapter } = require('./clickhouse-dialog-adapter');
const { createSchemaScopes } = require('./schema-scope');
const { createSchemaScopeChooser } = require('./schema-scope-vscode');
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
/** An input box. It closes when `signal` says that nobody wants its answer any more. */
async function showInput(vscode, options, signal) {
 if(!signal)return vscode.window.showInputBox(options);
 if(signal.aborted)return undefined;
 const source=new vscode.CancellationTokenSource(),close=()=>source.cancel();
 signal.addEventListener('abort',close,{once:true});
 try{return await vscode.window.showInputBox(options,source.token);}finally{signal.removeEventListener('abort',close);source.dispose();}
}
async function promptOpenBaoToken(vscode, profile, signal) {
 const auth=normalizeOpenBao(profile.auth);
 return showInput(vscode,{title:profile.name,password:true,ignoreFocusOut:true,
  prompt:'OpenBao token for '+reviewedEndpoint(auth)+' · this attempt only',
  validateInput:value=>value ? undefined : 'Enter the scoped OpenBao token.'},signal);
}
async function promptProfileCredentials(vscode, record, signal) {
 const profile = record.profile, ask = options => showInput(vscode, options, signal);
 if (profile.transport && !profile.transport.address) throw Error('Edit the connection and enter its local socket path or pipe name.');
 const jks = profileUsesJksTrust(profile);
 if (jks && !profile.tls.trustStorePath) throw Error('Select the local JKS truststore in the profile editor first.');
 const encrypted = profileRequiresClientPassphrase(profile);
 if (encrypted && !(profile.tls.pfxPath || profile.tls.keyPath)) throw Error('Select the local client identity files in the profile editor first.');
 const credentials = {};
 if(usesOpenBao(profile)){
  credentials.openBaoToken=await promptOpenBaoToken(vscode,profile,signal);
  if(credentials.openBaoToken===undefined)return null;
 }
 if (!profile.auth && !(record.hasAvailablePassword || record.hasSavedPassword)) {
  credentials.password = await ask({title:profile.name,
   prompt:'Database password · not saved by Connect',password:true,ignoreFocusOut:true});
  if (credentials.password === undefined) return null;
 }
 if (jks) {
  credentials.trustStorePassphrase = await ask({title:profile.name,
   prompt:'JKS truststore passphrase · this attempt only',password:true,ignoreFocusOut:true,
   validateInput:value=>value ? undefined : 'Enter the JKS truststore passphrase.'});
  if (credentials.trustStorePassphrase === undefined) return null;
 }
 if (encrypted) {
  credentials.clientIdentityPassphrase = await ask({title:profile.name,
   prompt:'Client identity passphrase · this attempt only',password:true,ignoreFocusOut:true,
   validateInput:value=>value ? undefined : 'Enter the client identity passphrase.'});
  if (credentials.clientIdentityPassphrase === undefined) return null;
 }
 if (profileRequiresSshCredential(profile)) {
  const name = profile.ssh.authentication === 'encrypted-key' ? 'SSH key passphrase' : 'SSH password';
  credentials.sshCredential = await ask({title:profile.name,
   prompt:name+' · this attempt only',password:true,ignoreFocusOut:true,
   validateInput:value=>value ? undefined : 'Enter the '+name+'.'});
  if (credentials.sshCredential === undefined) return null;
 }
 return credentials;
}
async function reviewSessionModeChange(vscode, database, previous, next) {
 if(previous?.sessionControl===next?.sessionControl)return undefined;
 const isOpen=id=>id!==undefined&&(database.activeConnectionProfile?.()?.id===id||database.sources?.has(id)&&Boolean(database.sources.record(id).db));
 const connected=isOpen(previous?.id)||database.hasProfileConsole?.(previous?.id);
 if(!connected)return undefined;
 const answer=await vscode.window.showWarningMessage('Apply Changes',{
  modal:true,
  detail:'No keeps the connected sessions and their current mode until reconnect. Yes disconnects all sessions for this data source; uncommitted transactions will be rolled back. Finish active or uncertain work first.'
 },'No','Yes');
 return answer==='No'?'keep':answer==='Yes'?'disconnect':null;
}
function registerConnectionProfiles(context,vscode,{database,desktop=false,jdbc,sqlite,duckdb,contents,getMode=()=>undefined,
 profileState=context.workspaceState,
 globalProfileState,
 getJavaHome=()=>vscode.workspace.getConfiguration?.('rocketbrain.java')?.get('javaHome'),
 schemaScopes=createSchemaScopes({memento:context.workspaceState}),
 network,
 sources=createJdbcSources({getJavaHome,getMemory:()=>vscode.workspace.getConfiguration('rocketbrain.database').get('jdbcMemory')}),
 createService=config=>new MysqlService(config,{reportActivity:database.activityLog?.createReporter()})}){
 const passwords={state:passwordNotes(context,profileState),secrets:context.secrets,sessionId:vscode.env?.sessionId};
 const areSeveral=database.sources?.maxConnected>1,hasConnection=id=>database.sources.has(id)&&Boolean(database.sources.record(id).db);
 const managerOptions={secrets:context.secrets,connect:database.connectMysql,disconnect:database.disconnectMysql,getActiveProfile:database.activeConnectionProfile,
  ...areSeveral&&{areSeveral,isConnected:hasConnection},isTrusted:()=>vscode.workspace.isTrusted,createService,openProfileConsole:database.openProfileConsole,hasProfileConsole:database.hasProfileConsole,nameProfileConsoles:database.nameProfileConsoles,applySessionMode:database.applySessionMode,getJavaHome,sessionId:vscode.env?.sessionId,
  hasSourceOptions:id=>database.sourceOptions?.has(id)===true,
  ...network&&{network,approveServer:profile=>network.approveServer('mysql',profile)}};
 // How the drivers get to their servers, and what is asked about a server (source-network-vscode.js).
 const ways=network?{routed:network.routed,protect:network.protect}:{},once=(source,ask)=>network?network.approveSource(source,ask):ask();
 const projectManager=createConnectionProfiles({state:profileState,...managerOptions});
 const globalManager=desktop&&globalProfileState
  ? createConnectionProfiles({state:globalProfileState,...managerOptions}) : null;
 const {sourceOptions}=database;
 const isOfAll=id=>globalManager?.list().some(row=>row.id===id)===true;
 sourceOptions?.locate(isOfAll);network?.locate(isOfAll);
 const manager=globalManager ? createScopedConnectionProfiles({project:projectManager,
  global:globalManager,activeProfile:database.activeConnectionProfile}) : projectManager;
 const viewOptions=()=>database.explorerViewOptions?.read()??viewDefaults;
 const editors=new Map(),dialogSessions=new Map(),dialogAutoConsoles=new Map(),subscriptions=[];let closed=false,schemaCatalog;
 const dynamoDbLocalConsoles=new Map();
 const clickhouseProjectionDocuments=new Map(),clickhouseProjectionScheme='rocketbrain-clickhouse-projection';
 const templateAdapter=createDataSourceTemplates({state:context.globalState||profileState,
  isTrusted:()=>vscode.workspace.isTrusted});
 const events=new vscode.EventEmitter();
 const sqliteAdapter=sqlite&&createSqliteDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  changed:previous=>{if(previous)sqliteTree.discard(previous);events.fire();database.refreshDatabaseExplorer?.();}});
 const duckDbAdapter=duckdb&&createDuckDbDialogAdapter({state:profileState,
  isTrusted:()=>vscode.workspace.isTrusted,
  changed:()=>{
   const session=duckdb.savedSession?.();
   if(session&&!duckDbAdapter.list().some(row=>row.id===session.profileId&&
    row.revision===session.revision&&row.profile.client===session.profileClient&&
    row.profile.file===session.profileFile&&row.profile.name===session.name))duckdb.close?.();
   events.fire();database.refreshDatabaseExplorer?.();
  }});
 const sqlServerAdapter=createSqlServerDialogAdapter({...ways,...network&&{approveServer:profile=>network.approveServer('sqlserver',profile)},scopeOf:schemaScopes.get,state:profileState,passwords,run:sources.run,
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
 const oracleAdapter=createOracleDialogAdapter({...ways,...network&&{approveServer:profile=>network.approveServer('oracle',profile)},scopeOf:schemaScopes.get,state:profileState,passwords,run:sources.run,
  isTrusted:()=>vscode.workspace.isTrusted,
  getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local Oracle JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Classpath SHA-256 '+plan.classpathFingerprint,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR'});
 const h2Adapter=createH2DialogAdapter({...ways,scopeOf:schemaScopes.get,state:profileState,passwords,run:sources.run,
  isTrusted:()=>vscode.workspace.isTrusted,
  getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local H2 JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:source=>once(source,async()=>await vscode.window.showWarningMessage(
   'Trust this H2 database before connecting?',
   {modal:true,detail:[source.name,source.file||source.endpoint,
    ...(source.sha256?['Database file SHA-256 '+source.sha256]:[]),source.warning,
    'H2 Java aliases may access host files with the database server account.'].join('\n\n')},
   'Trust H2 Database')==='Trust H2 Database')});
 const hsqldbAdapter=createHSQLDBDialogAdapter({...ways,scopeOf:schemaScopes.get,state:profileState,passwords,run:sources.run,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local HSQLDB JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:source=>once(source,async()=>await vscode.window.showWarningMessage(
   'Trust this HSQLDB database before connecting?',
   {modal:true,detail:[source.name,source.file||source.endpoint,
    ...(source.sha256?['Database files SHA-256 '+source.sha256]:[]),source.warning].join('\n\n')},
   'Trust HSQLDB Database')==='Trust HSQLDB Database')});
 const derbyAdapter=createDerbyDialogAdapter({...ways,scopeOf:schemaScopes.get,state:profileState,passwords,open:sources.openSession,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow these local Apache Derby JDBC JARs to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    ...plan.libraries.map(item=>item.jar+' · SHA-256 '+item.sha256),
    'Classpath SHA-256 '+plan.classpathFingerprint,
    'Use only driver JARs you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JARs')==='Approve Exact JARs',
  approveSource:source=>once(source,async()=>await vscode.window.showWarningMessage(
   'Trust this Apache Derby database before connecting?',
   {modal:true,detail:[source.name,source.file||source.endpoint,
    ...(source.sha256?['Database service SHA-256 '+source.sha256]:[]),source.warning].join('\n\n')},
   'Trust Derby Database')==='Trust Derby Database')});
 const cockroachAdapter=createCockroachDialogAdapter({...ways,scopeOf:schemaScopes.get,state:profileState,passwords,open:sources.openSession,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local PostgreSQL JDBC driver JAR to execute for CockroachDB?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:source=>once(source,async()=>await vscode.window.showWarningMessage(
   'Trust this CockroachDB cluster before connecting?',
   {modal:true,detail:[source.name,source.endpoint,
    source.security,...(source.ca?['CA file '+source.ca]:[]),
    source.warning].join('\n\n')},'Trust CockroachDB Cluster')==='Trust CockroachDB Cluster')});
 const firebirdAdapter=createFirebirdDialogAdapter({...ways,state:profileState,passwords,run:sources.run,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local Jaybird JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:source=>once(source,async()=>await vscode.window.showWarningMessage(
   'Trust this Firebird database before connecting?',
   {modal:true,detail:[source.name,source.endpoint,source.warning].join('\n\n')},
   'Trust Firebird Database')==='Trust Firebird Database')});
 const clickhouseAdapter=createClickHouseDialogAdapter({...ways,scopeOf:schemaScopes.get,state:profileState,passwords,run:sources.run,
  isTrusted:()=>vscode.workspace.isTrusted,getJavaHome,
  changed:()=>{events.fire();database.refreshDatabaseExplorer?.();publishConsoleAvailability();},
  approve:async plan=>await vscode.window.showWarningMessage(
   'Allow this local ClickHouse JDBC driver JAR to execute under your account?',
   {modal:true,detail:[plan.jar,'SHA-256 '+plan.sha256,'Driver '+plan.driverClass,
    'Use only a driver JAR you trust. The JVM uses your account permissions.'].join('\n\n')},
   'Approve Exact JAR')==='Approve Exact JAR',
  approveSource:source=>once(source,async()=>await vscode.window.showWarningMessage(
   'Trust this ClickHouse database before connecting?',
   {modal:true,detail:[source.name,source.endpoint,source.warning].join('\n\n')},
   'Trust ClickHouse Database')==='Trust ClickHouse Database')});
 // What the rows of the data sources, Deactivate and the status bar tell of their connections (docs/desktop-04980-data-sources.md).
 let publishStates=()=>{};
 const sourceStates=createSourceStates({isReadOnly:id=>database.isReadOnlySource?.(id)===true,mysql:()=>database.sources,isActive:id=>database.activeConnectionProfile?.()?.id===id,withdraw:id=>manager.withdraw?.(id),
  sessionsOf:id=>database.sourceSessions?.(id)??listSessions().filter(row=>String(row.profileId).toLowerCase()===String(id).toLowerCase()),
  others(){
   if(closed||!vscode.workspace.isTrusted)return [];
   const dynamo=dynamoDbLocalAdapter.session()?.profileId,duck=duckdb?.savedSession?.()?.profileId;
   return [...live.rows().map(row=>{const isOpen=row.engine!=='sqlite'&&row.active();return {id:row.id,name:row.name,isOpen,isKnown:isOpen||row.engine==='sqlite',holds:['derby','cockroach'].includes(row.engine)};}),
    ...dynamoDbLocalAdapter.list().map(row=>({id:row.id,name:row.profile.name,isOpen:dynamo===row.id})),
    // DuckDB is open while its query editor holds its program.
    ...(duckDbAdapter?.list()??[]).map(row=>({id:row.id,name:row.profile.name,isOpen:duck===row.id,hasSession:duck===row.id,holds:true}))];
  },
  changed:()=>publishStates(),
  announce({name,text}){
   const plain=()=>vscode.window.showWarningMessage(`${name}: ${text}`);
   if(desktop)void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.sourceBalloon',{title:name,text})).catch(plain);else void plain();
  }});
 for(const adapter of [sqlServerAdapter,oracleAdapter,h2Adapter,hsqldbAdapter,derbyAdapter,cockroachAdapter,firebirdAdapter,clickhouseAdapter,dynamoDbLocalAdapter])sourceStates.follow(adapter);
 if(database.sources)subscriptions.push(sourceStates.watch(database.sources));
 // For the commands of others that end with a failure of a data source: isTold(error, mark() from before the command) says that the user knows it.
 const toldFailures={mark:sourceStates.mark,isTold:sourceStates.isTold,unannounced:sourceStates.unannounced};
 database.attachToldFailures?.(toldFailures);
 let sqlFileDialect;
 const sqliteTree=sqliteAdapter&&createSqliteProfileTree(vscode,{adapter:sqliteAdapter,options:viewOptions,contents,
  changed:()=>{if(!closed)database.refreshDatabaseExplorer?.();}});
 const live=createLiveConsoles({sourceOptions,onStartupError:(id,name,messages)=>database.startupFailed?.(id,name,messages),sqliteTree,execute:(id,...args)=>vscode.commands.executeCommand(id,...args),isTrusted:()=>!closed&&vscode.workspace.isTrusted,database,sources,sqliteAdapter,jdbc,
  onRefreshError:name=>void vscode.window.showWarningMessage(`Could not refresh ${name} after the schema change. Refresh the data source in Database Explorer.`),
  adapters:{sqlserver:sqlServerAdapter,oracle:oracleAdapter,h2:h2Adapter,hsqldb:hsqldbAdapter,derby:derbyAdapter,cockroach:cockroachAdapter,firebird:firebirdAdapter,clickhouse:clickhouseAdapter}});
 let searchTabs;
 const driverSearch=createJdbcSearch({live,jdbc,contents,trusted:()=>!closed&&vscode.workspace.isTrusted,execute:(id,...args)=>vscode.commands.executeCommand(id,...args),stored:()=>searchTabs?.stored});
 // Search Everywhere: the names of all sources (docs/desktop-05750-database-search.md). The editor in front says what Context Data Sources is.
 const sourceSearch=createSourceSearch({live,database,sqliteTree,driverSearch,trusted:()=>!closed&&vscode.workspace.isTrusted,execute:(id,...args)=>vscode.commands.executeCommand(id,...args),definitions:()=>searchTabs?.mysql,ddl:()=>ddl,
  contextOf:()=>{const document=vscode.window.activeTextEditor?.document;return document&&(live.ofFile(document.uri)?.id??database.consoleSourceId?.(document));}});
 const {kept}=driverSearch;
 // With another tunnel or other SSL settings the open connection of a source is not the one that its page shows. The next use connects it again.
 if(network)subscriptions.push(network.onDidChange(id=>{const row=live.find(id);if(row&&row.engine!=='sqlite'&&row.active())row.close();}));
 live.jdbcOutline=kept?.read;
 live.jdbcCatalog=driverSearch.catalog;
 const schemaChooser=createSchemaScopeChooser(vscode,{scopes:schemaScopes,live,catalogOf:driverSearch.catalog,outlineOf:row=>kept?.read(row),isTrusted:()=>!closed&&vscode.workspace.isTrusted,isDesktop:desktop});
 const jdbcDocumentation=createJdbcDocumentation({live,search:driverSearch,sources,trusted:()=>!closed&&vscode.workspace.isTrusted});
 const mysqlPreviews=require('./mysql-documentation-preview').createMysqlPreviews(()=>!closed&&vscode.workspace.isTrusted);
 subscriptions.push(mysqlPreviews);
 live.diagramOutline=item=>item.engine==='sqlite'?sqliteTree?.diagramOutline(item.id,item.revision):live.jdbcOutline?.(item);
 live.openDiagramObject=target=>driverSearch.open(target);
 if(kept){
  jdbc?.attachOutlines?.(kept);
  subscriptions.push(events.event(kept.remember));
  kept.remember();
  if(desktop&&vscode.window.onDidChangeWindowState)subscriptions.push(watchSourceContents(vscode,{
   contents,database,live,sqliteTree,inUse:id=>sourceStates.inUse(id)||jdbc?.connectionPending?.(id),trusted:()=>!closed&&vscode.workspace.isTrusted
  }));
 }
 if(database.openLiveTable)jdbc?.attachTableOpener?.((object,id,connectionId)=>{
  const row=live.find(id);
  if(row?.kind!=='jdbc-profile'||!row.active()||jdbc.connectionId(id)!==connectionId)throw Error('The JDBC connection changed. Select the object again.');
  return live.openTable(row,object);
 });
 // A console file connects when it is opened without questions, else when it runs.
 database.attachConsoleConnector?.({available:id=>Boolean(live.find(id))||manager.list().some(row=>row.id===id),engine:id=>live.find(id)?.engine,dialect:id=>live.find(id)?.dialect,catalogKey:live.catalogKey,catalog:live.catalog,columnsOf:live.columnsOf,schemaNames:live.schemaNames,schemaOf:live.schemaOf,
  connect:uri=>vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',{profileId:database.describeEditorFile(uri)?.profileId,fileUri:uri.toString(),shown:true})});
 // DuckDB runs through its own program and DynamoDB through its own language.
 const otherSourceOf=node=>{for(let at=node;at;at=at.parent)if(['duckdb-profile','dynamodb-local-profile'].includes(at.kind))return at;};
 function publishConsoleAvailability(){
  const focused=database.selectedDatabaseExplorerItem?.();
  void vscode.commands.executeCommand?.('setContext','rocketbrain.dedicatedConsoleAvailable',Boolean(vscode.workspace.isTrusted&&(
   live.ofNode(focused)||focused?.kind==='dynamodb-local-profile'&&dynamoDbLocalAdapter.session()?.profileId===focused.profileId||
   manager.list().length>0&&!otherSourceOf(focused))));
 }
 let hasSources;
 function publishSources() {
  const has = manager.list().length > 0 || Boolean(sqliteAdapter?.list().length) || Boolean(duckDbAdapter?.list().length) ||
   sqlServerAdapter.list().length > 0 || oracleAdapter.list().length > 0 || h2Adapter.list().length > 0 ||
    hsqldbAdapter.list().length > 0 || derbyAdapter.list().length > 0 || cockroachAdapter.list().length > 0 || firebirdAdapter.list().length > 0 || clickhouseAdapter.list().length > 0 || dynamoDbLocalAdapter.list().length > 0;
  if(has!==hasSources)void vscode.commands.executeCommand?.('setContext','rocketbrain.hasDatabaseProfiles',hasSources=has);
 }
 function publishProfiles() {
  publishSources();
  publishConsoleAvailability();
  events.fire();
  database.sourcesChanged?.(manager.list().map(({id})=>id));
 }
 // A source of the other engines that is removed in Database Explorer is told by the events alone.
 subscriptions.push(events.event(publishSources));
 database.setDatasetProfileSource?.(manager.datasetProfileSource);
 const listSessions = database.profileSessionList || (() => []);
 const mysqlTree = createProfileTree(vscode, { changes: events.event, listProfiles: manager.list,
  activeProfile: database.activeConnectionProfile, listSessions });
 const duckDbSource=duckDbAdapter&&duckdb&&createDuckDbProfileTree(vscode,{adapter:duckDbAdapter,options:viewOptions,duckdb});
 const tree = {...mysqlTree,getChildren(parent){
  if(parent?.children)return parent.children();
  if(parent)return mysqlTree.getChildren(parent);
  const roots=mysqlTree.getChildren();
  return [...roots,...(duckDbSource?.getChildren()||[])];
 }};
 if(sqliteAdapter)database.attachSqliteSource?.(sqliteTree);
 const ddl=desktop&&context.workspaceState?registerDdlSources(vscode,{state:context.workspaceState,options:viewOptions,refresh:()=>database.refreshDatabaseExplorer?.(),
  selected:()=>database.selectedDatabaseExplorerItem?.(),ownSource:document=>Boolean(database.describeEditorFile?.(document.uri)),fileDialect:uri=>sqlFileDialect?.(uri)}):undefined;
 if(ddl)database.attachDdlSource?.(ddl.tree);
 if(duckDbSource)database.attachDuckDbSource?.(duckDbSource);
  database.attachSqlServerSource?.(createSqlServerProfileTree(vscode,{adapter:sqlServerAdapter,options:viewOptions,kept}));
 subscriptions.push(vscode.workspace.onDidCloseTextDocument?.(document=>{
  if(document.uri.scheme===clickhouseProjectionScheme)
   clickhouseProjectionDocuments.delete(document.uri.path.split('/')[1]);
  dynamoDbLocalConsoles.delete(document.uri.toString());
 })||{dispose(){}});
  database.attachOracleSource?.(createOracleProfileTree(vscode,{adapter:oracleAdapter,options:viewOptions,kept}));
  database.attachH2Source?.(createH2ProfileTree(vscode,{adapter:h2Adapter,options:viewOptions,kept}));
  database.attachHSQLDBSource?.(createHSQLDBProfileTree(vscode,{adapter:hsqldbAdapter,options:viewOptions,kept}));
  database.attachDerbySource?.(createDerbyProfileTree(vscode,{adapter:derbyAdapter,options:viewOptions,kept}));
  database.attachCockroachSource?.(createCockroachProfileTree(vscode,{adapter:cockroachAdapter,options:viewOptions,kept}));
  database.attachFirebirdSource?.(createFirebirdProfileTree(vscode,{adapter:firebirdAdapter,options:viewOptions,kept}));
  database.attachClickHouseSource?.(createClickHouseProfileTree(vscode,{adapter:clickhouseAdapter,options:viewOptions,kept}));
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
 subscriptions.push(vscode.languages?.registerDefinitionProvider?.([{language:'sql',scheme:'file'}],{async provideDefinition(document,position,token){
  const row=live.ofFile(document?.uri);
  if(row?.engine!=='clickhouse'||!row.active()||closed||!vscode.workspace.isTrusted||document.languageId!=='sql'||token?.isCancellationRequested)return;
  const version=document.version;
  const reference=projectionAt(document.getText(),document.offsetAt(position));
  if(!reference)return;
  const opened=clickhouseAdapter.session(row.id);
  const current=()=>!closed&&vscode.workspace.isTrusted&&!token?.isCancellationRequested&&!document.isClosed&&
   document.version===version&&clickhouseAdapter.session(row.id)?.connectionId===opened.connectionId;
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
 database.attachDynamoDbLocalSource?.(createDynamoDbLocalProfileTree(vscode,{adapter:dynamoDbLocalAdapter,options:viewOptions}));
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
 const pass=async (record,signal)=>promptProfileCredentials(vscode,{...record,
  hasAvailablePassword:await manager.availablePassword(record.id)},signal);
 const connectNow=(row,input)=>sourceStates.connecting({id:row.id,name:row.profile.name},()=>manager.connect({id:row.id,...input}));
 /** Connects a saved source for mysql-sources.js, which tells of it itself. False: it asks for a password, and nobody may be asked or nobody answered. */
 async function connectSource(id,{quiet=false,signal}={}){
  trusted();
  const row=manager.list().find(item=>item.id.toLowerCase()===String(id).toLowerCase());
  if(!row)throw Error('This connection profile no longer exists.');
  const asks=profileUsesJksTrust(row.profile)||profileRequiresClientPassphrase(row.profile)||profileRequiresSshCredential(row.profile)||usesOpenBao(row.profile)||
   !row.profile.auth&&!row.hasSavedPassword&&!await manager.availablePassword(row.id);
  const credentials=quiet?asks?null:{}:await pass(row,signal);
  if(!credentials||signal?.aborted)return false;
  trusted();
  await manager.connect({id:row.id,...credentials});
  return true;
 }
 function trusted(){if(closed||!vscode.workspace.isTrusted)throw Error('Trust this open workspace before managing connections.');}
 // New Query Console of the data source whose connection is open in Database Explorer.
 const newConsole=profileId=>vscode.commands.executeCommand('rocketbrain.db.files.newConsole',{profileId});
 const consoleOf=(label,adapter)=>target=>{
  trusted();
  const id=target?.profileId??target?.objectTarget?.profileId;
  const opened=adapter.session?.(id)??adapter.active?.(id);
  if(!opened)throw Error(`Open the ${label} data source first.`);
  return newConsole(opened.profileId??opened.id);
 };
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
 const command=(id,action)=>subscriptions.push(vscode.commands.registerCommand(id,async(...args)=>{const before=sourceStates.mark();try{return await action(...args);}catch(error){
  // The user stopped it, or a balloon with the name of the data source says it already.
  if(error?.code==='ROCKETBRAIN_JDBC_CANCELLED'||sourceStates.isTold(error,before))return;
  const message=/^ROCKETBRAIN_JDBC(?:_|$)/u.test(error?.code||'')
   ?safeJdbcError(error) : error.message;
  // The command is over: a console that waits for its connection does not wait until the notice is closed.
  void vscode.window.showErrorMessage('Rocketbrain: '+message);}}));
 // Only a row still selected when the answer arrives owns the popup.
 // A row that is handed over, as by a diagram, need not be the chosen one.
 command('rocketbrain.db.sourceDocumentation',async given=>{const item=given??database.selectedDatabaseExplorerItem?.();
  if(!item||item.virtualKind||!vscode.workspace.isTrusted||closed)return;
  const selected=()=>!closed&&vscode.workspace.isTrusted&&(given!==undefined||database.selectedDatabaseExplorerItem?.()===item);
  const page=await sqliteTree?.rowDocumentation(item)??await jdbcDocumentation.row(item,selected).catch(()=>undefined);
  return selected()?page:undefined;});
 // Search Everywhere reads the saved SQLite files and the current or last known JDBC names.
 const searchDefinitionScheme='rocketbrain-search-definition';
 command('rocketbrain.db.openJdbcSearchResult',target=>driverSearch.open(target));
 // The data sources of every engine stand by their names alone and open their consoles (docs/desktop-04630-search-everywhere-sources.md).
 command('rocketbrain.db.searchSavedObjects',async request=>{
  if(closed||!vscode.workspace.isTrusted||typeof request?.term!=='string'||request.term.length>128)return [];
  const kinds=Array.isArray(request.kinds)?request.kinds.filter(kind=>typeof kind==='string'):undefined;
  const all=await sourceSearch.search({term:request.term,kinds,scope:request.scope,without:request.without,withMysql:request.withMysql===true});
  if(closed||!vscode.workspace.isTrusted)return [];
  return firstDatabaseMatches(all,request.term).map(found=>({...found,
   preview:`${searchDefinitionScheme}:/${encodeURIComponent(String(found.name).replace(/[\\/]/g,'_'))}.sql?${encodeURIComponent(JSON.stringify(found.target))}`}));
 });
 // The list of the window: the sources, and that of the editor in front.
 command('rocketbrain.db.searchedSources',async()=>sourceSearch.list());
 command('rocketbrain.db.openNamedSearchResult',target=>sourceSearch.open(target));
 // A host without content providers (the tests) gets none; the list of disposables then has no hole.
 if(vscode.workspace.registerTextDocumentContentProvider)subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(searchDefinitionScheme,{
  async provideTextDocumentContent(uri,token){
   if(closed||!vscode.workspace.isTrusted)return '';
   let target;try{target=JSON.parse(uri.query);}catch{return '';}
    if(target?.dataSource===true)return '-- A data source has no definition';
    if(target?.jdbc===true)return driverSearch.definitionText(target,token);
    if(target?.mysql===true||target?.ddl===true)return sourceSearch.definitionText(target);
    if(!sqliteTree)return '';
   return sqliteTree.definitionText(target).catch(error=>`-- ${error.message}`);
  }}));
 // Show table preview and the count line of that window.
 command('rocketbrain.db.sourceDocumentationPreview',async target=>{
  if(closed||!vscode.workspace.isTrusted)return;
  if(typeof target?.ticket==='string'&&target.ticket.startsWith('mysql:'))return mysqlPreviews.preview(target);
  if(typeof target?.ticket==='string')return jdbcDocumentation.preview(target).catch(()=>undefined);
  if(sqliteTree&&typeof target?.profileId==='string'&&typeof target.name==='string')
   return sqliteTree.tablePreview(target.profileId,target.name,{count:target.count===true});});
 // Quick Documentation of a table or a column named in a SQL console of a SQLite file, below the caret (docs/desktop-04430-editor-documentation.md).
 command('rocketbrain.db.editorDocumentation',async(uri,offset)=>{
  if(!vscode.workspace.isTrusted||!sqliteTree||typeof uri!=='string'||!Number.isInteger(offset))return undefined;
  const document=vscode.workspace.textDocuments.find(item=>item.uri.toString()===uri);
  const profileId=document&&database.describeEditorFile?.(document.uri)?.profileId;
  return profileId?sqliteTree.nameDocumentation(profileId,document.getText(),offset).catch(()=>undefined):undefined;});
 let demoSqlite;
 command('rocketbrain.connections.demoSqlite',async()=>{
  trusted();
  if(!sqliteAdapter||!sqlite)throw Error('The SQLite data source adapter is unavailable.');
  if(!context.globalStorageUri?.fsPath)throw Error('The Demo SQLite storage directory is unavailable.');
  demoSqlite??=createDemoSqliteSource({directory:context.globalStorageUri.fsPath,
   wasmFile:require('node:path').join(context.extensionPath,'dist','sql-wasm.wasm'),
   adapter:sqliteAdapter,sqlite,isTrusted:()=>vscode.workspace.isTrusted,
   openQuery:row=>vscode.commands.executeCommand('rocketbrain.db.files.openDefaultConsole',{profileId:row.id})});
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
  // Opened for nothing in particular, the window shows the data source of the chosen row, as DataGrip 2026.3 does.
  // The toolbar hands over what its view knows; only these say what to open.
  if(!['selectedId','engine','startAdd','startDuplicate','importFromClipboard','url','file','section','addDriver','ddl','ddlId','ddlFrom'].some(key=>options?.[key])){
   // From the editor it is the data source of the console.
   const text=options?.place==='editor'?vscode.window.activeTextEditor?.document:undefined,used=text&&(database.consoleSourceId?.(text)??live.ofFile(text.uri)?.id);
   const chosen=used?undefined:database.selectedDatabaseExplorerItem?.(),ddlId=ddl?.of(chosen);
   let own=chosen;while(own&&own.kind!=='profile')own=own.parent;
   const selectedId=used?used:ddlId?undefined:own?.profileId??live.ofNode(chosen)?.id??otherSourceOf(chosen)?.profileId;
   options=ddlId?{ddlId}:selectedId?{selectedId}:options;
  }
  let clipboardProfile;
  if(options?.importFromClipboard){
   trusted();
   clipboardProfile=parseDataSourceSnippet(await vscode.env.clipboard.readText());
  }
  const sessionId=randomUUID();
  const connections=createDataSourceDialogSession(manager,{
   isTrusted:()=>vscode.workspace.isTrusted,
   selectedId:clipboardProfile?undefined:options?.selectedId,
   engine:clipboardProfile?undefined:options?.engine,
   startDuplicate:clipboardProfile||options?.ddlId?false:options?.startDuplicate,
   clipboardProfile,
   jdbcAdapter:jdbc?.dialogAdapter,driverAdapter:jdbc?.dialogDriverAdapter,
   customJdbcAdapter:jdbc?.dialogSourceAdapter,
    sqliteAdapter,duckDbAdapter,sqlServerAdapter,localDbAdapter,oracleAdapter,h2Adapter,hsqldbAdapter,derbyAdapter,cockroachAdapter,firebirdAdapter,clickhouseAdapter,dynamoDbLocalAdapter,templateAdapter,
   schemaCatalog,database,schemaScopes:schemaChooser,sourceNetwork:network,sshConfigurations:network?.ssh,
   // The dialog shows itself why its data source could not be connected.
   connectSaved:({id,revision,engine,credential,openConsole})=>sourceStates.unannounced(id,async()=>{
    trusted();
    if(engine==='mysql'||engine==='mariadb'){
     const current=manager.list().find(row=>row.id===id&&row.revision===revision&&
      (!row.profile.provider||row.profile.provider===engine));
     if(!current)throw Error('The saved data source changed before connecting. Reopen it.');
     const connected=await connectNow(current,{password:credential?.password,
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
    if(engine==='postgresql'&&jdbc?.updateContext)await jdbc.updateContext();
    else if(engine==='postgresql'){
     await vscode.commands.executeCommand('setContext','rocketbrain.jdbcConnected',Boolean(jdbc?.active?.()));
     await vscode.commands.executeCommand('setContext','rocketbrain.postgreSqlPlans',Boolean(jdbc?.supportsPostgreSqlPlans?.()));
     await vscode.commands.executeCommand('setContext','rocketbrain.postgreSqlMeasurements',Boolean(jdbc?.supportsPostgreSqlMeasurements?.()));
     await vscode.commands.executeCommand('setContext','rocketbrain.postgreSqlGrid',Boolean(jdbc?.supportsPostgreSqlGrid?.()));
    }
    database.refreshDatabaseExplorer?.();
    return connected;
   })
  });
  const session=ddl?.wrap(connections)??connections;
  let notice;
  try{
   if(options?.ddl===true&&ddl)await session.dispatch({action:'ddlAdd'});
   if(options?.ddlFrom&&ddl)await session.dispatch({action:'ddlFrom',request:options.ddlFrom});
   if(options?.ddlId&&ddl){await session.dispatch({action:'ddlSelect',id:options.ddlId});if(options.startDuplicate===true)await session.dispatch({action:'duplicate'});}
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
  // What is wrong with an edit is said in the window itself: a notice would stand in the main window behind it.
  const result=await session.dispatch(action).catch(error=>({failed:/^ROCKETBRAIN_JDBC(?:_|$)/u.test(error?.code||'')?safeJdbcError(error):error.message}));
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
 // The table opens with a connection of its own, after the catalog it was chosen from proved to be the current one.
 const tableOf=adapter=>async target=>{
  trusted();
  const at=target?.objectTarget||target,request=adapter.objectRequest(at);
  if(database.openLiveTable)return live.openTable(live.find(at.profileId),at.object);
  if(database.openJdbcTableData)return database.openJdbcTableData(request);
  const report=await request.load();
  return database.publishJdbcResult?.({sql:request.sql,source:request.source,report});
 };
 const disconnect=adapter=>target=>{
  trusted();
  const id=typeof target==='string'?target:target?.profileId??target?.objectTarget?.profileId;
  if(target!==undefined&&!id)throw Error('Select the data source to disconnect.');
  return adapter.closeSaved(id);
 };
 command('rocketbrain.sqlServer.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:sqlServerAdapter,label:'SQL Server',target});});
 command('rocketbrain.sqlServer.disconnect',disconnect(sqlServerAdapter));
 command('rocketbrain.sqlServer.openObject',tableOf(sqlServerAdapter));
 command('rocketbrain.sqlServer.newQuery',consoleOf('SQL Server',sqlServerAdapter));
 command('rocketbrain.connections.oraclePickDriverJar',async()=>{
  trusted();
  const [file]=await vscode.window.showOpenDialog({title:'Select a Local Oracle JDBC Driver JAR',
   openLabel:'Choose JAR',canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
   filters:{'JDBC driver':['jar']}})||[];
  if(!file)return;
  if(file.scheme!=='file'||file.authority)throw Error('Choose a local Oracle JDBC JAR on this extension host.');
  return file.fsPath;
 });
 command('rocketbrain.oracle.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:oracleAdapter,label:'Oracle',target});});
 command('rocketbrain.oracle.disconnect',disconnect(oracleAdapter));
 command('rocketbrain.oracle.newQuery',consoleOf('Oracle',oracleAdapter));
 command('rocketbrain.h2.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:h2Adapter,label:'H2',target});});
 command('rocketbrain.h2.disconnect',disconnect(h2Adapter));
 command('rocketbrain.h2.newQuery',consoleOf('H2',h2Adapter));
 command('rocketbrain.h2.openObject',tableOf(h2Adapter));
 command('rocketbrain.hsqldb.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:hsqldbAdapter,label:'HSQLDB',target});});
 command('rocketbrain.hsqldb.disconnect',disconnect(hsqldbAdapter));
 command('rocketbrain.hsqldb.newQuery',consoleOf('HSQLDB',hsqldbAdapter));
 command('rocketbrain.hsqldb.openObject',tableOf(hsqldbAdapter));
 command('rocketbrain.derby.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:derbyAdapter,label:'Derby',target});});
 command('rocketbrain.derby.disconnect',disconnect(derbyAdapter));
 command('rocketbrain.derby.newQuery',consoleOf('Apache Derby',derbyAdapter));
 command('rocketbrain.derby.openObject',tableOf(derbyAdapter));
 command('rocketbrain.cockroach.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:cockroachAdapter,label:'CockroachDB',target});});
 command('rocketbrain.cockroach.disconnect',disconnect(cockroachAdapter));
 command('rocketbrain.cockroach.newQuery',consoleOf('CockroachDB',cockroachAdapter));
 command('rocketbrain.cockroach.openObject',tableOf(cockroachAdapter));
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
 command('rocketbrain.firebird.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:firebirdAdapter,label:'Firebird',target});});
 command('rocketbrain.firebird.disconnect',disconnect(firebirdAdapter));
 command('rocketbrain.firebird.newQuery',consoleOf('Firebird',firebirdAdapter));
 command('rocketbrain.firebird.openObject',tableOf(firebirdAdapter));
 command('rocketbrain.clickhouse.openSaved',target=>{trusted();return openSavedSource({vscode,adapter:clickhouseAdapter,label:'ClickHouse',target});});
 command('rocketbrain.clickhouse.disconnect',disconnect(clickhouseAdapter));
 command('rocketbrain.clickhouse.newQuery',consoleOf('ClickHouse',clickhouseAdapter));
 command('rocketbrain.clickhouse.openObject',tableOf(clickhouseAdapter));
 command('rocketbrain.oracle.openObject',tableOf(oracleAdapter));
 const clearSqlite=schemas=>async(item,items)=>{
  trusted();
  const row=item??database.selectedDatabaseExplorerItem?.();
  const chosen=Array.isArray(items)&&items.length>1?items:database.selectedDatabaseExplorerItems?.()??[];
  if(!sqliteTree||row?.kind!=='sqlite-profile')throw Error('Choose a saved SQLite data source.');
  await sqliteTree.clearCached(chosen.includes(row)?chosen:[row],schemas);
  if(schemas)database.refreshDatabaseExplorer?.();
 };
 command('rocketbrain.sqlite.forgetCachedSchemas',clearSqlite(true));
 command('rocketbrain.sqlite.clearStoredSources',clearSqlite(false));
 command('rocketbrain.sqlite.openSaved',async target=>{
  trusted();
  const row=sqliteAdapter?.list().find(item=>item.id===target?.profileId&&item.revision===target.revision);
  if(!row)throw Error('The SQLite data source changed. Reopen Database Explorer.');
  // A file that cannot be read says so in its row.
  await sqliteTree.refresh(row.id,row.revision).catch(()=>{});
  database.refreshDatabaseExplorer?.();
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
 let openDefinition;
 command('rocketbrain.sqlite.openSavedDefinition',async target=>{
  trusted();
  const row=sqliteAdapter?.list().find(item=>item.id===target?.profileId&&item.revision===target.revision);
  if(!row)throw Error('The SQLite data source changed. Reopen Database Explorer.');
   const {sqliteObjectSource}=require('./sqlite-object-editor-vscode');
  const alive=()=>Boolean(sqliteAdapter.list().find(item=>item.id===row.id&&item.revision===row.revision));
  const trigger=target.kind==='trigger',options={...(trigger&&{kind:'trigger'}),...(target.place&&{place:target.place})};
  return openDefinition({key:'sqlite:'+row.id,object:{schema:'main',name:target.name,kind:trigger?'trigger':'table'},source:row.profile.name,alive,
    ...sqliteObjectSource(live,row.id,row.revision,row.profile.file,target.name,options),
   openData:()=>live.openTable(live.find(row.id),{name:trigger?target.table:target.name,schema:'main',kind:trigger?'table':target.kind})});
 });
 command('rocketbrain.sqlite.openSavedObject',async target=>{
  trusted();
  const row=live.find(target?.profileId);
  if(row?.engine!=='sqlite'||row.revision!==target.revision)throw Error('The SQLite data source changed. Reopen Database Explorer.');
  // A column row of Search Everywhere opens its table at that column (docs/desktop-04660-search-everywhere-column.md).
 return live.openTable(row,target.object,undefined,typeof target.column==='string'?{column:target.column}:undefined);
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
  if(sourceOptions?.has(selected.id))await sourceOptions.set(copy.id,sourceOptions.get(selected.id));
  return openEditor(copy.id);
 });
 command('rocketbrain.connections.connect',async value=>{if(!await reviewConnectionTrust())return;trusted();const r=await choose(value);if(!r)return;const credentials=await pass(r);if(!credentials)return;return connectNow(r,credentials);});
 // Whether connecting asks the user for something.
 const asksFirst=async({id,profile})=>usesOpenBao(profile)||profileUsesJksTrust(profile)||profileRequiresClientPassphrase(profile)||
  Boolean(profileRequiresSshCredential(profile))||!profile.auth&&!await manager.availablePassword(id);
 // A console that only opens says nothing when its server is away. Its first statement will.
 const withoutNoise=async(value,action)=>{try{return await action();}catch(error){if(!value?.quiet)throw error;}};
 command('rocketbrain.connections.openDedicatedConsole',async value=>{
  if(!await reviewConnectionTrust())return;
  trusted();
  const requestedId=typeof value==='string'?value:value?.profileId;
  const focused=database.selectedDatabaseExplorerItem?.();
  const liveRow=live.find(requestedId)??(requestedId?undefined:live.ofNode(focused));
  if(liveRow){
   if(!value?.fileUri)return newConsole(liveRow.id);
   if(value.quiet&&!liveRow.active())return;
   return withoutNoise(value,()=>live.openConsole(liveRow,{fileUri:value.fileUri,right:value.right===true,preview:value.preview===true,shown:value.shown===true}));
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
   const other=duckDbAdapter?.list().some(row=>row.id===requestedId);
   throw Error(other?'DuckDB opens its own query editor. Use its row in Database Explorer.':'This connection profile no longer exists.');
  }
  if(!requestedId&&otherSourceOf(focused))throw Error('Open this data source from Database Explorer to query it.');
  if(!manager.list().length)throw Error('Add a data source before opening a query console.');
  const selected=await choose(value);
  if(!selected)return;
  if (desktop && !value?.fileUri) return newConsole(selected.id);
  if(value?.quiet&&await asksFirst(selected))return;
  const credentials=await pass(selected);
  if(!credentials)return;
  return withoutNoise(value,()=>manager.openDedicatedConsole({id:selected.id,revision:selected.revision,...credentials,
   ...(value?.fileUri && {fileUri:value.fileUri}), ...(value?.right === true && {right:true}),
   ...(value?.preview === true && {preview:true}), ...(value?.shown === true && {shown:true})}));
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
 // The schemas a source shows. Its connection keeps the schema of its settings: with another one it would be another connection, and its rows would lose
 // what is kept of them. Only a source whose schemas nobody read is connected first.
 command('rocketbrain.connections.selectSchema',async value=>{
  trusted();const r=await choose(value);if(!r)return;
  if(!await schemaCatalog.available(r.id).then(()=>true,()=>false))await database.sources.connect(r.id,{front:!desktop});
  return vscode.commands.executeCommand('rocketbrain.schemaCatalog.select',{profileId:r.id});
 });
 // The list of the schemas to read (rocketbrainSchemaScope.ts) asks for the names of a connected source again.
 command('rocketbrain.connections.schemaScope',({id,operation}={})=>{if(operation!=='refresh')throw Error('Choose what to do with the schemas.');return schemaChooser.refresh(id);});
 command('rocketbrain.connections.remove',async value=>{trusted();
  const liveRow=live.find(typeof value==='string'?value:value?.profileId);
  if(liveRow){
   if(await vscode.window.showWarningMessage('Remove '+liveRow.name+'? Its connection and its open consoles will be disconnected.',{modal:true},'Remove')!=='Remove')return;
   const result=await database.disconnectProfileSource?.(liveRow.id,()=>true);
   if(result?.state==='retained')return result;
   await live.close(liveRow);
   const removed=await live.remove(liveRow);await sourceOptions?.forget(liveRow.id);await network?.forget(liveRow.id);await schemaChooser.forget(liveRow.id);
   return removed;
  }
  const r=await choose(value);if(!r)return;if(await vscode.window.showWarningMessage('Remove '+r.profile.name+' and its saved password? An active connection will be disconnected.',{modal:true},'Remove connection')!=='Remove connection')return;const removed=await manager.remove({id:r.id,expectedRevision:r.revision,disconnect:true});await sourceOptions?.forget(r.id);await network?.forget(r.id);return removed;});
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
    for(const id of sessionProfileIds)if(!next.has(id)&&id!==activeId)manager.expireSessionPassword(id); // It keeps that of a source whose tree is connected.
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
  // The others come and go beside the one in front, and nobody else tells of them.
  if(areSeveral)subscriptions.push(database.sources.onDidChange(({sourceId,kind})=>{
   if(!['connected','disconnected'].includes(kind)||sourceId===database.activeConnectionProfile()?.id)return;
   if(kind==='disconnected'&&!listSessions().some(row=>row.profileId===sourceId))manager.expireSessionPassword(sourceId);
   events.fire();
  }));
 let captureSource, revealSource;
 if (desktop) {
  const view = vscode.window.createTreeView('rocketbrain.connections', { treeDataProvider: tree });
  function selectedSource() {
   const node = view.activeItem;
   return view.visible && node?.kind === 'profile' ? node.profileId : database.selectedDatabaseProfileId?.();
  }
  // The row of a data source itself, not of something inside it.
  const consoleSource = node => Boolean(node && !node.parent?.profileId && (node.kind === 'profile' || live.kinds.has(node.kind)));
  /** The data source the focused row belongs to, whatever its engine. */
  function selectedDialogSource(node=database.selectedDatabaseExplorerItem?.()) {
   if(node?.kind==='profile')return node.profileId;
   return vscode.workspace.isTrusted&&(live.ofNode(node)?.id??otherSourceOf(node)?.profileId)||selectedSource();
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
   const selected=database.selectedDatabaseExplorerItem?.(),rows=database.selectedDatabaseExplorerItems?.()??[];
   void vscode.commands.executeCommand('setContext', 'rocketbrain.db.explorer.sqliteSourcesSelected',
    selected?.kind==='sqlite-profile'&&rows.every(row=>row?.kind==='sqlite-profile'));
   void vscode.commands.executeCommand('setContext', 'rocketbrain.connections.sourceSelected', Boolean(selectedDialogSource()));
   void vscode.commands.executeCommand('setContext', 'rocketbrain.db.explorer.consoleSourceSelected',
    consoleSource(selected));
   void vscode.commands.executeCommand('setContext', 'rocketbrain.db.ddlRow', ddl?.placeOf(selected) ?? '');
   publishConsoleAvailability();
   publishSourceKeys();
  }
  // What the data source of the chosen row allows, or of the rows above it: something to end, contents to work with, and changes.
  const sourceKeys = new Map();
  // The row of a console session has actions of its own, and its data source stays with them.
  const sourceIdOf = row => row?.kind === 'session' ? undefined : rowSource(row)?.id;
  function publishSourceKeys(stateOf = sourceStates.snapshot()) {
   const id = vscode.workspace.isTrusted ? sourceIdOf(database.selectedDatabaseExplorerItem?.()) ?? selectedDialogSource() : undefined, state = id ? stateOf(id) : {};
   for (const [name, on] of [['Connected', sourceStates.isConnected(state)], ['Known', Boolean(state.isKnown)], ['Writable', Boolean(state.isWritable)]]) if (sourceKeys.get(name) !== on) {
    sourceKeys.set(name, on); void vscode.commands.executeCommand('setContext', `rocketbrain.databaseSource${name}`, on);
   }
  }
  subscriptions.push(view, view.onDidChangeActiveItem(publishSelection), view.onDidChangeVisibility(publishSelection));
  if (database.onDidChangeDatabaseTreeSelection) {
   subscriptions.push(database.onDidChangeDatabaseTreeSelection(publishSelection));
  }
  // Rename… of a data source row (Shift+F6) asks for the new name in a small window and saves it as Name of Data Sources and
  // Drivers is saved, without connecting (DataGrip 2026.3, _local/qa-0348; docs/desktop-03480-rename-data-source.md).
  command('rocketbrain.connections.renameSelectedSource', async item => {
   trusted();
   const focused = item ?? database.selectedDatabaseExplorerItem?.();
   const id = !focused?.parent?.profileId && isSourceRow(focused) ? selectedDialogSource(focused) : undefined;
   if (!id) throw Error('Choose a data source to rename.');
   const opened = await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen', { selectedId: id });
   const act = async request => {
    const answer = await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', { sessionId: opened.sessionId, ...request });
    if (answer?.failed) throw Error(answer.failed);
    return answer;
   };
   let closed = false;
   try {
    const name = opened.selectedId === id ? opened.dataSources.find(row => row.id === id)?.name : undefined;
    if (name === undefined) throw Error('This data source no longer exists.');
    const answer = await vscode.commands.executeCommand('rocketbrain.desktop.projectItemDialog', { kind: 'question', title: 'Rename', width: 410,
     text: `Rename data source '${name}' to:`, name: { value: name }, buttons: [{ id: 'ok', label: 'OK' }] });
    if (answer?.action !== 'ok' || typeof answer.name !== 'string' || answer.name === name) return;
    await act({ action: 'edit', values: { name: answer.name } });
    const saved = await act({ action: 'ok', connect: false });
    if (!saved?.closed) throw Error(saved?.problem?.message || 'The data source was not renamed.');
    closed = true;
    database.refreshDatabaseExplorer?.();
   } finally {
    if (!closed) await act({ action: 'cancel' }).catch(() => undefined);
   }
  });
  // Set Color of a data source row: the colour of the data source, its rows below it, its consoles' tabs and their toolbar (DataGrip
  // 2026.3, _local/qa-0351/observed.md; docs/desktop-03510-data-source-colors.md). The workbench paints them from what is sent here.
  const colors = createDataSourceColors(context.workspaceState), rowColors = createRowColors(context.workspaceState);
  const folderKey = path => `folder:${path}`;
  const sourceRow = item => isSourceRow(item) && !item.parent?.profileId && typeof item.profileId === 'string';
  let colorTimer, colorsSent = '', sourceHandles = {};
  const publishColors = () => {
   clearTimeout(colorTimer);
   colorTimer = setTimeout(async () => {
    if (!desktop || !database.databaseExplorerChildren) return;
    const rows = {}, folders = {}, moves = {}, sources = [], legacy = new Map(manager.list().map(row => [row.id, row.profile?.color]));
    // What Move offers on each data source row: the menu reads it as it opens, before the row's own context keys arrive.
    const moveFlags = id => { const on = database.sourcePlaces?.moves(id); return on ? `${on.up ? 'u' : ''}${on.down ? 'd' : ''}${on.inFolder ? 'f' : ''}` : undefined; };
    const visit = async (items, parentHandle, depth) => {
     const handles = rowHandles(items, parentHandle);
     for (const item of items) {
      if (sourceRow(item)) {
       rows[handles.get(item)] = item.profileId.toLowerCase(); sources.push({ id: item.profileId, legacy: legacy.get(item.profileId) });
       const flags = moveFlags(item.profileId); if (flags !== undefined) moves[handles.get(item)] = flags;
      }
      else if ((item?.kind === 'group' || item?.kind === 'source-folder') && depth < 17) {
       if (item.kind === 'source-folder') folders[handles.get(item)] = colors.get(folderKey(item.folderPath));
       await visit(await database.databaseExplorerChildren(item) || [], handles.get(item), depth + 1);
      }
     }
    };
    try { await visit(await database.databaseExplorerChildren(undefined) || [], '0', 0); } catch { return; }
    sourceHandles = rows; publishStates();
    // The consoles open in tabs, by the data source they belong to, and the SQL files attached to a data source: their tabs and
    // their rows of the Files window, whose handle is '1/' and the file's address (docs/desktop-04240-attached-file-colors.md).
    const resources = {}, files = {}, attached = new Map(database.attachedSqlFiles?.() ?? []);
    for (const tab of vscode.window.tabGroups?.all.flatMap(group => group.tabs) ?? []) {
     const uri = tab.input?.uri, source = uri && (database.consoleSourceOf?.(uri) ?? attached.get(uri.toString()));
     if (source) { resources[uri.toString()] = source.toLowerCase(); sources.push({ id: source, legacy: legacy.get(source) }); }
    }
    for (const [file, source] of attached) { files[`1/${file}`] = source.toLowerCase(); sources.push({ id: source, legacy: legacy.get(source) }); }
    const message = { colors: colors.shown(sources), rows, resources, folders, moves, objects: rowColors.shown(), files }, text = JSON.stringify(message);
    if (text === colorsSent) return;
    colorsSent = text;
    void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.dataSourceColors', message)).catch(() => { colorsSent = ''; });
   }, 50);
  };
  subscriptions.push(colors.onDidChange(publishColors), rowColors.onDidChange(publishColors), { dispose: () => clearTimeout(colorTimer) });
  if (database.onDidChangeDatabaseExplorer) subscriptions.push(database.onDidChangeDatabaseExplorer(publishColors));
  if (database.onDidChangeSqlFileProfile) subscriptions.push(database.onDidChangeSqlFileProfile(publishColors));
  if (vscode.window.tabGroups?.onDidChangeTabs) subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(publishColors));
  publishColors();
  // The state of each data source row, its tooltip, the keys of the chosen one, and in the status bar what is under way with a button that ends it.
  // The window may still have those of an extension host that ended.
  let stateTimer, statesSent = '', tooltipsSent = '{}', activityItem, stopItem;
  function showActivity() {
   // A host without a status bar (the tests) shows nothing.
   if (!vscode.window.createStatusBarItem) return;
   const running = sourceStates.activity(), now = running.at(-1);
   if (!now) { activityItem?.hide(); stopItem?.hide(); return; }
   if (!activityItem) {
    [activityItem, stopItem] = [['databaseActivity', 'Data Source Activity', 100.2], ['databaseActivityStop', 'Stop Data Source Activity', 100.1]].map(([id, name, priority]) =>
     Object.assign(vscode.window.createStatusBarItem(id, vscode.StatusBarAlignment.Right, priority), { name }));
    stopItem.text = '$(error)';
    subscriptions.push(activityItem, stopItem);
   }
   // The name of a schema is no icon.
   activityItem.text = now.text.replaceAll('$(', '$\u200b(');
   activityItem.tooltip = running.map(({ name, text }) => `${name}: ${text}`).join('\n');
   stopItem.tooltip = `Stop: ${now.name}`; stopItem.accessibilityInformation = { label: `Stop: ${now.name}`, role: 'button' };
   stopItem.command = { command: 'rocketbrain.connections.stopSourceActivity', title: 'Stop', arguments: [now.id] };
   activityItem.show(); stopItem.show();
  }
  publishStates = () => {
   stateTimer ??= setTimeout(() => {
    stateTimer = undefined;
    if (closed) return;
    const stateOf = sourceStates.snapshot(), states = {}, tooltips = {};
    if (vscode.workspace.isTrusted) for (const [handle, id] of Object.entries(sourceHandles)) {
     const state = stateOf(id), tooltip = sourceStates.tooltipOf(state);
     const word = [sourceStates.wordOf(state), database.isReadOnlySource?.(id) && 'locked'].filter(Boolean).join(' ');
     if (word) states[handle] = word; if (tooltip) tooltips[id] = tooltip;
    }
    const text = JSON.stringify(states), told = JSON.stringify(tooltips);
    if (text !== statesSent) { statesSent = text; void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.dataSourceStates', states)).catch(() => { statesSent = ''; }); }
    // While the tree is drawn again no row is chosen for a moment. The keys stay, and are told when the row is back.
    if (!database.isDatabaseExplorerRowAway?.()) publishSourceKeys(stateOf); showActivity();
    // A row takes its tooltip when it is drawn.
    if (told !== tooltipsSent) { tooltipsSent = told; if (database.attachSourceTooltips) database.refreshDatabaseExplorer?.(); }
   }, 0);
  };
  database.attachSourceTooltips?.(id => vscode.workspace.isTrusted ? sourceStates.tooltipOf(sourceStates.snapshot()(id)) : undefined);
  subscriptions.push(events.event(() => publishStates()), { dispose: () => clearTimeout(stateTimer) });
  if (sourceOptions) subscriptions.push(sourceOptions.onDidChange(() => publishStates()));
  if (database.onDidChangeSourceSessions) subscriptions.push(database.onDidChangeSourceSessions(() => publishStates()));
  command('rocketbrain.connections.stopSourceActivity', id => { trusted(); return sourceStates.stop(id); });
  publishStates();
  // The row Set Color colors: a data source, a folder of data sources, whose colour is kept under 'folder:<path>', or a row below a
  // data source, whose colour is kept with the ids of the rows above it (docs/desktop-04230-row-colors.md).
  const rowsAbove = item => { const ids = []; for (let at = item?.parent, step = 0; at && step < 64; at = at.parent, step++) if (typeof at.id === 'string' && at.id) ids.push(at.id); return ids; };
  const belowSource = item => { for (let at = item?.parent, step = 0; at && step < 64; at = at.parent, step++) if (sourceRow(at)) return true; return false; };
  const objectRow = item => item && !sourceRow(item) && typeof item.id === 'string' && item.id && belowSource(item);
  const colorTarget = item => {
   const focused = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
   if (focused?.kind === 'source-folder' && typeof focused.folderPath === 'string' && focused.folderPath) return { key: folderKey(focused.folderPath), target: { kind: 'source-folder', folderPath: focused.folderPath } };
   // Set Custom Hue gives back the row it was opened for.
   if (focused?.kind === 'row' && typeof focused.id === 'string' && focused.id) return { row: { id: focused.id, above: Array.isArray(focused.above) ? focused.above : [] } };
   if (objectRow(focused)) return { row: { id: focused.id, above: rowsAbove(focused) } };
   if (!sourceRow(focused)) throw Error('Choose a data source to color.');
   return { key: focused.profileId, target: { kind: 'profile', profileId: focused.profileId }, legacy: manager.list().find(row => row.id === focused.profileId)?.profile?.color };
  };
  // A row of Set Color gives its colour first and the row it was chosen on after it.
  command('rocketbrain.connections.setColor', async (color, item) => {
   const target = colorTarget(item);
   if (target.row) await rowColors.set(target.row.id, color, target.row.above); else await colors.set(target.key, color);
  });
  // A row of Introspection Level gives the level first, 0 for Auto select and Default, and the row it was chosen on after it. What gets another level is read at once.
  command('rocketbrain.connections.introspectionLevel', async (level, item, items) => {
   trusted();
   const row = item?.kind ? item : database.selectedDatabaseExplorerItem?.(), again = await setLevels(database.sources, items?.length > 1 && items.includes(row) ? items : [row], level);
   for (const place of again) await vscode.commands.executeCommand('rocketbrain.db.forceRefreshMetadata', place);
  });
  // Apply to Children of a data source or a row below one: the rows below it go back to Auto, as in DataGrip.
  command('rocketbrain.connections.applyColorToChildren', async item => {
   const focused = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
   if (!(sourceRow(focused) || objectRow(focused)) || typeof focused.id !== 'string' || !focused.id) throw Error('Choose a data source or a row below one.');
   await rowColors.clearBelow(focused.id);
  });
  // Custom opens "Set Custom Hue" at the hue the row has, or at 0; the window colors it with the hue chosen there.
  command('rocketbrain.connections.customColor', async item => {
   const chosen = colorTarget(item);
   if (chosen.row) {
    const hue = /^hue:(\d{1,3})$/u.exec(rowColors.get(chosen.row.id) ?? '')?.[1];
    await vscode.commands.executeCommand('rocketbrain.desktop.customHueDialog', { source: chosen.row.id, target: { kind: 'row', ...chosen.row }, hue: hue ? Number(hue) : 0 });
    return;
   }
   const { key, target, legacy } = chosen, current = colors.get(key, legacy);
   const hue = /^hue:(\d{1,3})$/u.exec(current)?.[1];
   await vscode.commands.executeCommand('rocketbrain.desktop.customHueDialog', { source: key, target, hue: hue ? Number(hue) : 0 });
  });
  // Move of a data source row: Up and Down among the data sources of its level, To Top Level, and To Folder…, which asks for a
  // folder in a popup (DataGrip 2026.3, _local/qa-0351/observed.md; docs/desktop-03530-move-data-source.md).
  const places = database.sourcePlaces;
  const moveTarget = item => {
   const focused = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
   if (!sourceRow(focused)) throw Error('Choose a data source to move.');
   return focused;
  };
  const publishMoves = () => {
   const row = database.selectedDatabaseExplorerItem?.(), moves = places && sourceRow(row) ? places.moves(row.profileId) : { up: false, down: false, inFolder: false };
   for (const [key, on] of [['sourceMoveUp', moves.up], ['sourceMoveDown', moves.down], ['sourceInFolder', moves.inFolder], ['folderSelected', row?.kind === 'source-folder']]) void vscode.commands.executeCommand('setContext', `rocketbrain.db.${key}`, on);
  };
  if (places) {
   subscriptions.push(places.onDidChange(() => setTimeout(publishMoves, 0)));
   if (database.onDidChangeDatabaseTreeSelection) subscriptions.push(database.onDidChangeDatabaseTreeSelection(publishMoves));
   if (database.onDidChangeDatabaseExplorer) subscriptions.push(database.onDidChangeDatabaseExplorer(publishMoves));
   // The moved row stays selected, as in the original.
   const moved = async (item, move) => {
    const row = moveTarget(item);
    await move(row.profileId);
    database.refreshDatabaseExplorer?.();
    await Promise.resolve(database.revealDatabaseTreeItem?.(row)).catch(() => false);
    publishMoves();
   };
   command('rocketbrain.connections.moveUp', item => moved(item, id => places.move(id, -1)));
   command('rocketbrain.connections.moveDown', item => moved(item, id => places.move(id, 1)));
   command('rocketbrain.connections.moveToTopLevel', item => moved(item, id => places.toTopLevel(id)));
   // The folder row a folder action is for: the row of the menu, or the chosen row.
   const folderTarget = item => {
    const focused = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
    if (focused?.kind !== 'source-folder' || typeof focused.folderPath !== 'string' || !focused.folderPath) throw Error('Choose a folder of data sources.');
    return focused;
   };
   // Rename… of a folder row asks for the new name of the last part, as the original asks (_local/qa-0351/observed.md, f2.png).
   command('rocketbrain.connections.renameFolder', async item => {
    const row = folderTarget(item), name = row.folderPath.slice(row.folderPath.lastIndexOf('/') + 1);
    const answer = await vscode.commands.executeCommand('rocketbrain.desktop.projectItemDialog', { kind: 'question', title: 'Rename', width: 376, plain: true,
     text: `Rename folder '${name}' to:`, name: { value: name }, buttons: [{ id: 'ok', label: 'OK' }] });
    if (answer?.action !== 'ok' || typeof answer.name !== 'string' || answer.name === name) return;
    const before = places.folders().filter(path => path === row.folderPath || path.startsWith(`${row.folderPath}/`));
    const to = await places.renameFolder(row.folderPath, answer.name);
    for (const path of before) await colors.move(folderKey(path), folderKey(to + path.slice(row.folderPath.length)));
    database.refreshDatabaseExplorer?.();
   });
   // New > Folder: "Create a New Folder" (f3.png) makes an empty folder inside the folder row, and for any other row beside its data source.
   command('rocketbrain.connections.newFolder', async item => {
    let inside = ''; for (let at = item?.kind ? item : database.selectedDatabaseExplorerItem?.(); at && !inside; at = at.parent) if (at.kind === 'source-folder' && typeof at.folderPath === 'string') inside = at.folderPath;
    const name = await vscode.commands.executeCommand('rocketbrain.desktop.newFolderPopup', { title: 'Create a New Folder', value: 'New Folder' });
    if (typeof name !== 'string' || !name.trim()) return;
    places.newFolder(inside, name);
    database.refreshDatabaseExplorer?.();
   });
   command('rocketbrain.connections.moveToFolder', async item => {
    const row = moveTarget(item), folders = places.folders();
    // With no folder the name is asked at once; otherwise the folders are offered first, with New Folder.
    let folder = folders.length ? await vscode.commands.executeCommand('rocketbrain.desktop.moveToFolderPopup', { folders }) : '';
    if (folder === undefined || folder === null) return;
    if (folder === '') folder = await vscode.commands.executeCommand('rocketbrain.desktop.newFolderPopup', {});
    if (typeof folder !== 'string' || !folder.trim()) return;
    await moved(row, id => places.toFolder(id, folder));
   });
  }
  command('rocketbrain.connections.copyReference', item => {
   trusted();
   const id = item === undefined ? selectedSource() : item?.kind === 'profile' ? item.profileId : undefined;
   const row = manager.list().find(entry => entry.id === id);
   if (row) return vscode.env.clipboard.writeText(row.profile.name);
  });
  const openOtherConsole=source=>source.kind==='duckdb-profile'?vscode.commands.executeCommand('rocketbrain.duckdb.openSavedQuery',{profileId:source.profileId,revision:source.profileRevision}):
   vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',{profileId:source.profileId});
  command('rocketbrain.connections.openSelectedConsole', item => {
   const focused=item??database.selectedDatabaseExplorerItem?.();
   const liveRow=vscode.workspace.isTrusted&&live.ofNode(focused);
   if(liveRow)return vscode.commands.executeCommand('rocketbrain.db.files.openDefaultConsole',{profileId:liveRow.id});
   const other=vscode.workspace.isTrusted&&otherSourceOf(focused);
   if(other)return openOtherConsole(other);
   const profileId = selectedSource();
   if (profileId && vscode.workspace.isTrusted) {
    return vscode.commands.executeCommand('rocketbrain.db.files.openDefaultConsole',{profileId});
   }
  });
  command('rocketbrain.db.explorer.openSelectedDefaultConsole', () => {
   const focused=database.selectedDatabaseExplorerItem?.();
   if(!vscode.workspace.isTrusted||!consoleSource(focused))return;
   const row=live.ofNode(focused)??manager.list().find(item=>item.id===focused.profileId);
   if(row)return vscode.commands.executeCommand('rocketbrain.db.files.openDefaultConsole',{profileId:row.id,profileRevision:focused.sourceRevision??focused.profileRevision});
  });
  command('rocketbrain.connections.openFocusedDatabaseObject', () => {
   const focused = database.selectedDatabaseExplorerItem?.();
   // The tables of a PostgreSQL profile have a target and no command; they are opened below.
   if(focused?.objectTarget&&focused.command)return vscode.commands.executeCommand(focused.command.command,...focused.command.arguments);
   if (focused?.kind === 'jdbc-object' &&
       ['rocketbrain.jdbcObjectTable', 'rocketbrain.jdbcObjectView'].includes(focused.contextValue) &&
       vscode.workspace.isTrusted) {
    return vscode.commands.executeCommand('rocketbrain.jdbc.openObjectData', focused);
   }
   if(live.ofNode(focused)||otherSourceOf(focused))return live.kinds.has(focused.kind)||focused===otherSourceOf(focused)?vscode.commands.executeCommand('rocketbrain.connections.openSelectedConsole'):undefined;
   const profileId = selectedSource();
   return profileId ? vscode.commands.executeCommand('rocketbrain.connections.openSelectedConsole') :
    vscode.commands.executeCommand('rocketbrain.openSelectedTable');
  });
  command('rocketbrain.connections.disconnectSelectedSource', value => {
   const focused=value===undefined?database.selectedDatabaseExplorerItem?.():value;
   const askDisconnect=async(name,risk)=>{
    const impact = [];
    if (risk.inTransaction) impact.push('Uncommitted work will be rolled back.');
    if (risk.outcomeUnknown) impact.push('An interrupted write may already have committed. Disconnecting cannot resolve its outcome.');
    if (risk.editorCount) impact.push(`${risk.editorCount} linked SQL editors will lose their sessions.`);
    if (risk.hasDraft) impact.push('Changes in data tabs that are not submitted will be lost.');
    const label = 'Disconnect Data Source';
    return await vscode.window.showWarningMessage(`Disconnect ${name}?`,{ modal: true, detail: impact.join(' ') }, label) === label;
   };
   const liveRow=live.ofNode(focused);
   if(liveRow)return (async()=>{
    sourceStates.stopOpening(liveRow.id);
    const result=await database.disconnectProfileSource?.(liveRow.id,risk=>askDisconnect(liveRow.name,risk));
    // One that is still being connected has nothing to close yet.
    if(result?.state!=='retained'){liveRow.adapter?.stopConnecting?.(liveRow.id);await live.close(liveRow);}
    return result;
   })();
   const other=vscode.workspace.isTrusted&&otherSourceOf(focused);
   if(other){sourceStates.stopOpening(other.profileId);return other.kind==='duckdb-profile'?vscode.commands.executeCommand('rocketbrain.duckdb.close'):dynamoDbLocalAdapter.closeSaved();}
   // A row below a data source stands for it.
   const wanted = sourceIdOf(focused) ?? (value === undefined ? selectedSource() : undefined);
   if (!wanted || !vscode.workspace.isTrusted) return;
   const selected = manager.list().find(row => row.id.toLowerCase() === String(wanted).toLowerCase()), profileId = selected?.id;
   if (!selected) return;
   if (sourceStates.stopOpening(profileId)) manager.withdraw(profileId);
   return database.disconnectProfileSource(profileId, risk => askDisconnect(selected.profile.name, risk)).then(result=>{if(result?.state==='disconnected'||result?.state==='already-disconnected'){manager.withdraw(profileId);manager.expireSessionPassword(profileId);}return result;});
  });
  command('rocketbrain.connections.editSelectedSource', value => {
   const profileId = selectedDialogSource(value);
   if (profileId) return vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',{selectedId:profileId});
  });
  command('rocketbrain.connections.duplicateSelectedSource', value => {
   trusted();
   const profileId = selectedDialogSource(value);
   if (!profileId) throw Error('Select a saved data source in Database Explorer.');
   return vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    {selectedId:profileId,startDuplicate:true});
  });
  command('rocketbrain.connections.createSourceConsole', () => {
   const focused=database.selectedDatabaseExplorerItem?.(),liveRow=live.ofNode(focused);
   if(liveRow)return newConsole(liveRow.id);
   const other=otherSourceOf(focused);
   if(other)return openOtherConsole(other);
   const profileId = selectedSource();
   if (profileId) return newConsole(profileId);
  });
  command('rocketbrain.connections.selectSourceConsole', async item => {
   trusted();
   const focused = item ?? database.selectedDatabaseExplorerItem?.(), profileId = live.ofNode(focused)?.id ?? sourceIdOf(focused) ?? selectedSource();
   if (profileId) return vscode.commands.executeCommand('rocketbrain.db.files.pickSourceConsole',{profileId});
  });
  publishSelection();
 } else {
  subscriptions.push(vscode.window.registerTreeDataProvider('rocketbrain.connections', tree));
 }
 publishProfiles();
 const api={...manager,savedSourceCount,connectSource,toldFailures,sqliteDialogAdapter:sqliteAdapter,duckDbDialogAdapter:duckDbAdapter,sqlServerDialogAdapter:sqlServerAdapter,
  localDbSetupAdapter:localDbAdapter,
  onDidChangeSources:events.event,
  otherSourceOf,liveConsoles:live,schemaScopes:schemaChooser,ddlSources:ddl,jdbcDocumentation,mysqlPreviews,
  attachSqlFileDialect(read){sqlFileDialect=read;},
  attachSchemaCatalog(catalog){schemaCatalog=catalog;},
  attachDefinitions(open){openDefinition=open;},
  // What opens and reads the definitions that Search Everywhere finds: { mysql: { open, text }, stored: { openNamed, textNamed } }.
  sourceSearch,attachSearchTabs(tabs){searchTabs={...searchTabs,...tabs};},
   oracleDialogAdapter:oracleAdapter,h2DialogAdapter:h2Adapter,hsqldbDialogAdapter:hsqldbAdapter,derbyDialogAdapter:derbyAdapter,cockroachDialogAdapter:cockroachAdapter,firebirdDialogAdapter:firebirdAdapter,clickhouseDialogAdapter:clickhouseAdapter,dynamoDbLocalDialogAdapter:dynamoDbLocalAdapter,
  openEditor,handle,chooseSchemaComparisonOrigin,captureSource,revealSource,
  closeEditor(id){editors.get(id)?.panel.dispose();},editors:()=>[...editors.keys()],tree,
  async dispose(){if(closed)return;closed=true;for(const {panel}of editors.values())panel.dispose();
   editors.clear();for(const session of dialogSessions.values())session.dispose();dialogSessions.clear();dialogAutoConsoles.clear();
   sqliteAdapter?.dispose();duckDbAdapter?.dispose();sqlServerAdapter.dispose();oracleAdapter.dispose();h2Adapter.dispose();hsqldbAdapter.dispose();await derbyAdapter.dispose();await cockroachAdapter.dispose();firebirdAdapter.dispose();clickhouseAdapter.dispose();dynamoDbLocalAdapter.dispose();await manager.dispose();
   clickhouseProjectionDocuments.clear();
   ddl?.dispose();for(const s of subscriptions)s.dispose();events.dispose();}};context.subscriptions.push(api);return api;
}
module.exports={connectionHtml,registerConnectionProfiles,promptProfileCredentials,reviewAzureMysqlProfile};
