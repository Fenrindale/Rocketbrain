'use strict';

const net = require('node:net');
const { dnsName } = require('./connection-security');

/** Whether a host is this computer, so that nothing goes over a network. */
const thisComputer = host => ['127.0.0.1', '::1', 'localhost'].includes(String(host).toLowerCase());

/** The address of one server, on this computer or on another one. Not every driver takes IPv6 in its URL. */
const serverHost = (value, { ipv6 = false } = {}) => typeof value === 'string' && (net.isIP(value) === 4 || ipv6 && net.isIPv6(value) && !value.includes('%') || dnsName(value));
const urlHost = host => net.isIPv6(host) ? `[${host}]` : host;
const serverPort = value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 65535;

/** A database as a server of H2 or Derby is asked for it: by its name, or by a path on the computer of the server, such as ~/books. */
function serverDatabase(value) {
  if (typeof value !== 'string' || value.length > 512) return false;
  const parts = value.replace(/^(?:~\/|\.\/|\/|[A-Za-z]:\/)/u, '').split('/');
  return parts.every(part => /^[\p{L}\p{N}_](?:[\p{L}\p{N}_ .$-]*[\p{L}\p{N}_$-])?$/u.test(part));
}

module.exports = { thisComputer, serverHost, urlHost, serverPort, serverDatabase };
