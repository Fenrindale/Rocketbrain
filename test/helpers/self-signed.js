'use strict';

const crypto = require('node:crypto');

// A certificate for 127.0.0.1 and localhost, made for one test run.
const size = length => length < 128 ? Buffer.from([length]) : length < 256 ? Buffer.from([0x81, length]) : Buffer.from([0x82, length >> 8, length & 255]);
const part = (tag, ...items) => { const body = Buffer.concat(items); return Buffer.concat([Buffer.from([tag]), size(body.length), body]); };
const sequence = (...items) => part(0x30, ...items), number = value => part(2, value), name = text => sequence(part(0x31, sequence(part(6, Buffer.from([0x55, 4, 3])), part(0x0c, Buffer.from(text)))));
const time = date => part(0x17, Buffer.from(`${date.toISOString().replace(/[-:T]/gu, '').slice(2, 14)}Z`));

function selfSigned({ days = 1 } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), kind = sequence(part(6, Buffer.from('2a864886f70d01010b', 'hex')), part(5)), now = Date.now();
  const names = sequence(part(6, Buffer.from([0x55, 0x1d, 0x11])), part(4, sequence(part(0x82, Buffer.from('localhost')), part(0x87, Buffer.from([127, 0, 0, 1])))));
  const body = sequence(part(0xa0, number(Buffer.from([2]))), number(Buffer.concat([Buffer.from([1]), crypto.randomBytes(8)])), kind, name('rocketbrain test'), sequence(time(new Date(now - 86400000)), time(new Date(now + days * 86400000))), name('rocketbrain test'), publicKey.export({ type: 'spki', format: 'der' }), part(0xa3, sequence(names)));
  const whole = sequence(body, kind, part(3, Buffer.from([0]), crypto.sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${whole.toString('base64').replace(/(.{64})/gu, '$1\n')}\n-----END CERTIFICATE-----\n` };
}

module.exports = { selfSigned };
