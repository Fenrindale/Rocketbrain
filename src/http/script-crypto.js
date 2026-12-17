'use strict';

const crypto = require('node:crypto');

// What scripts of requests may compute: hashes, HMAC, the operations of crypto.subtle (which answer at once here) and web tokens.

const bytes = value => Object.prototype.toString.call(value) === '[object ArrayBuffer]' ? Buffer.from(value) : ArrayBuffer.isView(value) ? Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  : typeof value === 'string' ? Buffer.from(value, 'utf8') : Array.isArray(value) ? Buffer.from(value) : undefined;
const needBytes = (value, what = 'The data') => { const found = bytes(value); if (!found) throw TypeError(`${what} must be bytes or text`); return found; };
const coding = name => ({ utf8: 'utf8', 'utf-8': 'utf8', ascii: 'latin1', latin1: 'latin1', 'iso-8859-1': 'latin1', utf16le: 'utf16le', 'utf-16le': 'utf16le' })[String(name ?? 'UTF8').toLowerCase()] ?? 'utf8';
const base64 = (value, safe) => Buffer.from(String(value), safe ? 'base64url' : 'base64');

const summing = make => ({
  updateWithText(text, encoding) { make.update(Buffer.from(String(text), coding(encoding))); return this; },
  updateWithHex(text) { make.update(Buffer.from(String(text), 'hex')); return this; },
  updateWithBase64(text, safe) { make.update(base64(text, safe)); return this; },
  digest() { const done = make.digest(); return { toHex: () => done.toString('hex'), toBase64: safe => done.toString(safe ? 'base64url' : 'base64') }; },
});
const hashes = { md5: 'md5', sha1: 'sha1', sha256: 'sha256', sha384: 'sha384', sha512: 'sha512' };
const third = size => { const name = `sha3-${size ?? 256}`; if (!crypto.getHashes().includes(name)) throw Error(`SHA-3 has no ${size} bits`); return name; };
const signing = name => ({
  withTextSecret: (text, encoding) => summing(crypto.createHmac(name, Buffer.from(String(text), coding(encoding)))),
  withHexSecret: text => summing(crypto.createHmac(name, Buffer.from(String(text), 'hex'))),
  withBase64Secret: (text, safe) => summing(crypto.createHmac(name, base64(text, safe))),
});

// Keys stay here; a script holds a plain object that stands for one.
const keys = new WeakMap(), kinds = ['RSA-PSS', 'RSASSA-PKCS1-V1_5', 'RSA-OAEP', 'ECDSA', 'HMAC'], curves = { 'P-256': 'prime256v1', 'P-384': 'secp384r1', 'P-521': 'secp521r1' };
const digestName = value => { const name = (typeof value === 'string' ? value : value?.name ?? 'SHA-256').toLowerCase().replace('-', ''); if (!Object.hasOwn(hashes, name)) throw Error(`The hash ${name} is not known`); return name; };
const kindOf = algorithm => { const name = String(typeof algorithm === 'string' ? algorithm : algorithm?.name ?? '').toUpperCase(); if (!kinds.includes(name)) throw Error(`The algorithm ${name || 'without a name'} is not known`); return name; };
const keep = (key, algorithm, extractable, usages) => {
  const held = Object.freeze({ type: key.type, extractable: !!extractable, algorithm: Object.freeze({ ...(typeof algorithm === 'string' ? { name: algorithm } : algorithm) }), usages: Object.freeze([...usages ?? []]) });
  keys.set(held, key); return held;
};
const keyOf = held => { const key = keys.get(held); if (!key) throw TypeError('This is no key of crypto.subtle'); return key; };
const out = buffer => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length);
const padding = (kind, algorithm) => kind === 'RSA-PSS' ? { padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: algorithm?.saltLength ?? crypto.constants.RSA_PSS_SALTLEN_DIGEST } : kind === 'ECDSA' ? { dsaEncoding: 'ieee-p1363' } : {};
const oaep = held => ({ key: keyOf(held), padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: digestName(held.algorithm.hash) });
const subtle = {
  digest: (algorithm, data) => out(crypto.createHash(digestName(algorithm)).update(needBytes(data)).digest()),
  generateKey(algorithm, extractable, usages) {
    const kind = kindOf(algorithm);
    if (kind === 'HMAC') return keep(crypto.createSecretKey(crypto.randomBytes((algorithm.length ?? 512) / 8)), algorithm, extractable, usages);
    const exponent = algorithm.publicExponent ? [...needBytes(algorithm.publicExponent)].reduce((all, item) => all * 256 + item, 0) : 65537;
    const pair = kind === 'ECDSA' ? crypto.generateKeyPairSync('ec', { namedCurve: curves[algorithm.namedCurve] ?? algorithm.namedCurve }) : crypto.generateKeyPairSync('rsa', { modulusLength: algorithm.modulusLength ?? 2048, publicExponent: exponent });
    const split = kind === 'RSA-OAEP' ? [['encrypt', 'wrapKey'], ['decrypt', 'unwrapKey']] : [['verify'], ['sign']], some = names => (usages ?? []).filter(item => names.includes(item));
    return { publicKey: keep(pair.publicKey, algorithm, true, some(split[0])), privateKey: keep(pair.privateKey, algorithm, extractable, some(split[1])) };
  },
  importKey(format, data, algorithm, extractable, usages) {
    const kind = kindOf(algorithm), way = String(format).toLowerCase(), given = way === 'jwk' ? { ...data } : needBytes(data, 'The key');
    if (kind === 'HMAC') return keep(crypto.createSecretKey(way === 'jwk' ? Buffer.from(given.k, 'base64url') : given), algorithm, extractable, usages);
    const read = { jwk: () => given.d ? crypto.createPrivateKey({ key: given, format: 'jwk' }) : crypto.createPublicKey({ key: given, format: 'jwk' }), pkcs8: () => crypto.createPrivateKey({ key: given, format: 'der', type: 'pkcs8' }), spki: () => crypto.createPublicKey({ key: given, format: 'der', type: 'spki' }) };
    if (!Object.hasOwn(read, way)) throw Error(`A key in the format ${format} cannot be read`);
    return keep(read[way](), algorithm, extractable, usages);
  },
  exportKey(format, held) {
    const key = keyOf(held), way = String(format).toLowerCase(); if (!held.extractable) throw Error('This key may not be exported');
    if (way === 'jwk') return key.export({ format: 'jwk' });
    if (way === 'raw' && key.type === 'secret') return out(key.export());
    if (way !== (key.type === 'private' ? 'pkcs8' : key.type === 'public' ? 'spki' : 'raw')) throw Error(`This key has no ${format} form`);
    return out(key.export({ format: 'der', type: way }));
  },
  sign(algorithm, held, data) {
    const kind = kindOf(algorithm), key = keyOf(held), name = digestName(algorithm?.hash ?? held.algorithm.hash);
    return out(kind === 'HMAC' ? crypto.createHmac(name, key).update(needBytes(data)).digest() : crypto.sign(name, needBytes(data), { key, ...padding(kind, algorithm) }));
  },
  verify(algorithm, held, signature, data) {
    const kind = kindOf(algorithm), key = keyOf(held), name = digestName(algorithm?.hash ?? held.algorithm.hash), given = needBytes(signature, 'The signature');
    if (kind === 'HMAC') { const own = crypto.createHmac(name, key).update(needBytes(data)).digest(); return own.length === given.length && crypto.timingSafeEqual(own, given); }
    return crypto.verify(name, needBytes(data), { key, ...padding(kind, algorithm), ...(kind === 'RSA-PSS' && algorithm?.saltLength === undefined && { saltLength: crypto.constants.RSA_PSS_SALTLEN_AUTO }) }, given);
  },
  encrypt: (algorithm, held, data) => out(crypto.publicEncrypt(oaep(held), needBytes(data))),
  decrypt: (algorithm, held, data) => out(crypto.privateDecrypt(oaep(held), needBytes(data))),
};

// JSON Web Tokens with the ways to sign of RFC 7518.
const encode = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const tokenKind = name => { const found = /^(HS|RS|PS|ES)(256|384|512)$/u.exec(name ?? ''); if (!found) throw Error(`The algorithm ${name} is not known for a token`); return { way: found[1], hash: `sha${found[2]}`, more: padding({ PS: 'RSA-PSS', ES: 'ECDSA' }[found[1]]) }; };
const keyFor = (key, secret) => key && typeof key === 'object' && keys.get(key) || (secret ? crypto.createSecretKey(needBytes(key, 'The secret')) : key);
const signed = (text, key, name) => { const { way, hash, more } = tokenKind(name); return way === 'HS' ? crypto.createHmac(hash, keyFor(key, true)).update(text).digest() : crypto.sign(hash, Buffer.from(text), { key: keyFor(key), ...more }); };
const units = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31557600 };
const seconds = value => { if (typeof value === 'number') return value; const found = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|y)?$/u.exec(String(value).trim()); if (!found) throw Error(`"${value}" is no length of time`); return Math.round(Number(found[1]) * units[found[2] ?? 'ms']); };
const decode = token => { const [head, body, sign] = String(token).split('.'); try { return { header: JSON.parse(Buffer.from(head, 'base64url')), payload: JSON.parse(Buffer.from(body, 'base64url')), signature: sign ?? '' }; } catch { throw Error('This is no web token'); } };
const claims = [['issuer', 'iss'], ['audience', 'aud'], ['subject', 'sub'], ['jwtid', 'jti']], now = () => Math.floor(Date.now() / 1000);
const jwt = {
  sign(payload, key, options = {}) {
    const plain = typeof payload === 'string' || ArrayBuffer.isView(payload), body = plain ? needBytes(payload).toString('utf8') : { ...payload }, name = options.algorithm ?? 'HS256';
    if (!plain) {
      const at = body.iat ?? now(); if (!options.noTimestamp) body.iat = at;
      if (options.expiresIn !== undefined) body.exp = at + seconds(options.expiresIn);
      if (options.notBefore !== undefined) body.nbf = at + seconds(options.notBefore);
      for (const [from, to] of claims) if (options[from] !== undefined) body[to] = options[from];
    }
    const text = `${encode({ alg: name, typ: 'JWT', ...options.header, ...(options.keyid && { kid: options.keyid }) })}.${encode(body)}`;
    return `${text}.${signed(text, key, name).toString('base64url')}`;
  },
  verify(token, key, options = {}) {
    const { header, payload, signature } = decode(token), text = String(token).split('.').slice(0, 2).join('.'), allowed = [].concat(options.algorithms ?? options.algorithm ?? header.alg), { way, hash, more } = tokenKind(header.alg), given = Buffer.from(signature, 'base64url');
    if (!allowed.includes(header.alg)) throw Error(`The token is signed with ${header.alg}`);
    const same = own => own.length === given.length && crypto.timingSafeEqual(own, given);
    if (!(way === 'HS' ? same(signed(text, key, header.alg)) : crypto.verify(hash, Buffer.from(text), { key: keyFor(key), ...more }, given))) throw Error('The signature of the token is wrong');
    if (!options.ignoreExpiration && payload.exp !== undefined && now() >= payload.exp) throw Error('The token has expired');
    if (payload.nbf !== undefined && now() < payload.nbf) throw Error('The token is not valid yet');
    for (const [from, to] of claims) if (options[from] !== undefined && ![].concat(payload[to]).some(item => [].concat(options[from]).includes(item))) throw Error(`The token names another ${from}`);
    return payload;
  },
  decode: (token, options) => { const found = decode(token); return options?.complete ? found : found.payload; },
};

const scriptCrypto = {
  ...Object.fromEntries(Object.entries(hashes).map(([name, kind]) => [name, () => summing(crypto.createHash(kind))])), sha3: size => summing(crypto.createHash(third(size))),
  hmac: { ...Object.fromEntries(Object.entries(hashes).map(([name, kind]) => [name, () => signing(kind)])), sha3: size => signing(third(size)) },
  subtle, randomUUID: () => crypto.randomUUID(), getRandomValues: target => { crypto.randomFillSync(Buffer.from(target.buffer, target.byteOffset, target.byteLength)); return target; },
};

module.exports = { jwt, scriptCrypto };
