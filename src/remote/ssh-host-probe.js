'use strict';

const net = require('node:net');

function parseSshHost(address) {
  if (typeof address !== 'string' || !address || address.length > 300 || address !== address.trim()) return null;
  const at = address.indexOf('@');
  if (at !== -1 && (at !== address.lastIndexOf('@') || !/^[A-Za-z0-9_.-]{1,128}$/.test(address.slice(0, at)))) return null;
  const endpoint = at === -1 ? address : address.slice(at + 1);
  let host = endpoint;
  let port = 22;
  if (endpoint.startsWith('[')) {
    const close = endpoint.indexOf(']');
    if (close === -1) return null;
    host = endpoint.slice(1, close);
    const suffix = endpoint.slice(close + 1);
    if (suffix && !/^:[0-9]{1,5}$/.test(suffix)) return null;
    if (suffix) port = Number(suffix.slice(1));
    if (net.isIP(host) !== 6) return null;
  } else if (net.isIP(endpoint) !== 6 && endpoint.includes(':')) {
    const colon = endpoint.lastIndexOf(':');
    if (endpoint.indexOf(':') !== colon || !/^[0-9]{1,5}$/.test(endpoint.slice(colon + 1))) return null;
    host = endpoint.slice(0, colon);
    port = Number(endpoint.slice(colon + 1));
  }
  if (port < 1 || port > 65535 || host.length > 253) return null;
  if (!net.isIP(host)) {
    if (/^(?:[0-9]+\.){3}[0-9]+$/.test(host)) return null;
    const labels = host.split('.');
    if (labels.some(label => !/^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,61}[A-Za-z0-9])?$/.test(label))) return null;
  }
  return { host, port };
}

function probeSshHost(address, timeoutMs = 5000) {
  const target = parseSshHost(address);
  if (!target) return Promise.resolve({ kind: 'invalid' });
  return new Promise(resolve => {
    const socket = net.createConnection(target);
    let settled = false;
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    timer.unref();
    const finish = kind => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve({ kind, port: target.port });
    };
    socket.once('connect', () => finish('reachable'));
    socket.once('error', error => {
      const code = error.code;
      finish(code === 'ECONNREFUSED' ? 'refused' :
        code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? 'unresolved' :
          code === 'ETIMEDOUT' ? 'timeout' :
            code === 'ENETUNREACH' || code === 'EHOSTUNREACH' ? 'unreachable' : 'failed');
    });
  });
}

module.exports = { parseSshHost, probeSshHost };
