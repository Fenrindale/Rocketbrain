'use strict';

const crypto = require('node:crypto');

// A certificate authority for one test run: nothing on this computer trusts it.
const size = length => length < 128 ? Buffer.from([length]) : length < 256 ? Buffer.from([0x81, length]) : Buffer.from([0x82, length >> 8, length & 255]);
const part = (tag, ...items) => { const body = Buffer.concat(items); return Buffer.concat([Buffer.from([tag]), size(body.length), body]); };
const sequence = (...items) => part(0x30, ...items), number = value => part(2, value), identifier = hex => part(6, Buffer.from(hex, 'hex'));
const nameOf = text => sequence(part(0x31, sequence(identifier('550403'), part(0x0c, Buffer.from(text)))));
const time = date => part(0x17, Buffer.from(`${date.toISOString().replace(/[-:T]/gu, '').slice(2, 14)}Z`));
const pem = (type, body) => `-----BEGIN ${type}-----\n${body.toString('base64').replace(/(.{64})/gu, '$1\n').trimEnd()}\n-----END ${type}-----\n`;
const RSA_SHA256 = sequence(identifier('2a864886f70d01010b'), part(5)), TRUE = part(1, Buffer.from([255]));

function certificate({ subject, issuer, publicKey, signer, names = [], addresses = [], isAuthority }) {
  const now = Date.now(), extensions = [sequence(identifier('551d13'), TRUE, part(4, sequence(...isAuthority ? [TRUE] : [])))];
  if (names.length || addresses.length) extensions.push(sequence(identifier('551d11'), part(4, sequence(...names.map(name => part(0x82, Buffer.from(name))), ...addresses.map(address => part(0x87, Buffer.from(address.split('.').map(Number))))))));
  const body = sequence(part(0xa0, number(Buffer.from([2]))), number(Buffer.concat([Buffer.from([1]), crypto.randomBytes(8)])), RSA_SHA256, nameOf(issuer), sequence(time(new Date(now - 86400000)), time(new Date(now + 86400000))),
    nameOf(subject), publicKey.export({ type: 'spki', format: 'der' }), part(0xa3, sequence(...extensions)));
  return pem('CERTIFICATE', sequence(body, RSA_SHA256, part(3, Buffer.from([0]), crypto.sign('sha256', body, signer))));
}

/** { cert, issue({ subject, names, addresses, passphrase }) => { cert, key } } in PEM. */
function testAuthority(subject = 'Rocketbrain test authority') {
  const own = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    cert: certificate({ subject, issuer: subject, publicKey: own.publicKey, signer: own.privateKey, isAuthority: true }),
    issue({ subject: name, names, addresses, passphrase }) {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
      return { cert: certificate({ subject: name, issuer: subject, publicKey, signer: own.privateKey, names, addresses }),
        key: privateKey.export({ type: 'pkcs8', format: 'pem', ...(passphrase && { cipher: 'aes-256-cbc', passphrase }) }) };
    }
  };
}

module.exports = { testAuthority };
