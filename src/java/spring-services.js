'use strict';

const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const runFile = promisify(execFile);
const maximumRows = 100;
const bounded = value => typeof value === 'string' ? value.slice(0, 240) : '';
const validPid = value => Number.isInteger(value) && value > 0 && value <= 0xffffffff;

function listenerPid(netstat, address, port) {
  if (typeof netstat !== 'string' || netstat.length > 4 * 1024 * 1024) return;
  const found = new Set();
  for (const line of netstat.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 5 || fields[0].toUpperCase() !== 'TCP' || fields[3].toUpperCase() !== 'LISTENING') continue;
    const separator = fields[1].lastIndexOf(':');
    if (separator < 0 || Number(fields[1].slice(separator + 1)) !== port) continue;
    const host = fields[1].slice(0, separator).toLowerCase();
    const isV4 = address === 'localhost' || /^127(?:\.\d{1,3}){3}$/.test(address);
    const allowed = isV4 ? host === '0.0.0.0' || host === address || address === 'localhost' && /^127(?:\.\d{1,3}){3}$/.test(host) :
      host === '[::]' || host === '[::1]';
    if (!allowed) continue;
    const pid = Number(fields[4]);
    if (validPid(pid)) found.add(pid);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

async function localActuatorPid(baseUrl, invoke = runFile) {
  if (process.platform !== 'win32' || typeof baseUrl !== 'string') return;
  let url;
  try { url = new URL(baseUrl); } catch { return; }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!['http:', 'https:'].includes(url.protocol) ||
      host !== 'localhost' && host !== '::1' && !/^127(?:\.\d{1,3}){3}$/.test(host)) return;
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (!Number.isInteger(port) || port < 1 || port > 65535) return;
  const root = process.env.SystemRoot || 'C:\\Windows';
  try {
    const { stdout } = await invoke(path.join(root, 'System32', 'netstat.exe'), ['-ano', '-p', 'tcp'],
      { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 });
    return listenerPid(stdout, host, port);
  } catch { return; }
}

function springServiceSummary(snapshot, pid) {
  const rows = list => Array.isArray(list) ? list.slice(0, maximumRows) : [];
  const beans = rows((snapshot.contexts || []).flatMap(context => rows(context.beans).map(bean =>
    `${bounded(bean.name)}${bean.type ? ' · ' + bounded(bean.type) : ''}`)));
  const mappings = rows(snapshot.mappings).map(mapping =>
    `${rows(mapping.methods).join('|') || 'ANY'} ${rows(mapping.paths).map(bounded).join(', ')}${mapping.handlerMethod ? ' · ' + bounded(mapping.handlerMethod) : ''}`);
  const environment = rows(snapshot.environment?.sources).flatMap(source => rows(source.keys).map(key =>
    `${bounded(source.name)} · ${bounded(key)}`)).slice(0, maximumRows);
  return {
    pid, state: snapshot.state, baseUrl: bounded(snapshot.baseUrl), fetchedAt: snapshot.fetchedAt,
    counts: { beans: snapshot.counts?.beans || 0, mappings: snapshot.counts?.mappings || 0,
      propertyKeys: snapshot.counts?.propertyKeys || 0 },
    endpoints: Object.fromEntries(['beans', 'mappings', 'env'].map(key => [key, snapshot.endpoints?.[key]?.state || 'unavailable'])),
    profiles: rows(snapshot.environment?.activeProfiles).map(bounded), beans, mappings, environment,
  };
}

module.exports = { listenerPid, localActuatorPid, springServiceSummary, validPid };
