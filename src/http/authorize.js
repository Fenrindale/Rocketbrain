'use strict';

const { exchange } = require('./exchange');
const { readAddress } = require('./request-body');

// Tokens for {{$auth.token("name")}}: the configuration stands in the environment under Security > Auth. Tokens are kept until the
// window closes; one that has run out is asked for again, with the refresh token when there is one.

const uses = /\$auth\.(token|idToken)\(\s*(?:"([^"]+)"|'([^']+)')\s*\)/gu;
const namesIn = text => [...text.matchAll(uses)].map(found => ({ kind: found[1], name: found[2] ?? found[3], text: found[0] }));
const list = value => Array.isArray(value) ? value : value === undefined || value === '' ? [] : [value];

// The own parameters and headers of a configuration; one with a scope of its own goes only where it belongs.
function ownFields(values, place) {
  return Object.entries(values ?? {}).flatMap(([name, value]) => {
    const limited = value && typeof value === 'object' && !Array.isArray(value), where = limited ? value.Use ?? 'Everywhere' : 'Everywhere';
    return where === 'Everywhere' || where === place ? list(limited ? value.Value : value).map(item => [name, String(item)]) : [];
  });
}

function createAuthorization({ now = Date.now, send = exchange } = {}) {
  const kept = new Map(), log = [];
  const keyOf = (name, configuration) => `${name}\n${JSON.stringify(configuration)}`;
  async function ask(name, configuration, fields, { signal, secure, resolve }) {
    const address = readAddress(resolve(configuration['Token URL'] ?? ''), {}), id = resolve(configuration['Client ID'] ?? ''), secret = resolve(configuration['Client Secret'] ?? '');
    if (!configuration['Token URL']) throw Error(`The configuration ${name} has no Token URL`);
    const way = configuration['Client Credentials'] ?? 'basic', headers = [['Accept', 'application/json'], ['Content-Type', 'application/x-www-form-urlencoded'], ...ownFields(configuration['Custom Request Headers'], 'In Token Request').map(([key, value]) => [key, resolve(value)])];
    const body = new URLSearchParams(fields); const scope = resolve(configuration.Scope ?? ''); if (scope) body.set('scope', scope);
    for (const [key, value] of ownFields(configuration['Custom Request Parameters'], 'In Token Request')) body.append(key, resolve(value));
    if (way === 'in body' || way === 'none' || !secret) { body.set('client_id', id); if (secret && way !== 'none') body.set('client_secret', secret); }
    else { const part = value => new URLSearchParams([['v', value]]).toString().slice(2); headers.push(['Authorization', `Basic ${Buffer.from(`${part(id)}:${part(secret)}`).toString('base64')}`]); }
    const chunks = [], answer = await send({ method: 'POST', address, headers, body: Buffer.from(body.toString()) }, { redirect: false, timeout: 60000, connectionTimeout: 60000, signal, secure, onData: chunk => chunks.push(chunk) });
    let data; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Error(`${address.host} gave no token for ${name}: the answer ${answer.status} is no JSON`); }
    if (answer.status >= 400 || !data.access_token) throw Error(`${address.host} gave no token for ${name}: ${data.error_description ?? data.error ?? answer.status}`);
    const seconds = Number(data.expires_in), found = { access: String(data.access_token), id: data.id_token, refresh: data.refresh_token, until: Number.isFinite(seconds) && seconds > 0 ? now() + seconds * 1000 : Infinity };
    log.unshift({ name, at: now(), grant: fields.grant_type, address: address.href, scope: data.scope, until: found.until }); log.splice(50);
    return found;
  }
  return {
    log,
    forget(name) { for (const key of kept.keys()) if (name === undefined || key.startsWith(`${name}\n`)) kept.delete(key); },
    // The value of one use in a request.
    async token({ kind, name }, environment, options) {
      const configuration = environment?.Security?.Auth?.[name]; if (!configuration) throw Error(`The chosen environment has no Auth configuration ${name}`);
      const type = configuration.Type ?? 'OAuth2', grant = configuration['Grant Type'] ?? '';
      if (type === 'Mock') return options.resolve((kind === 'idToken' ? configuration['ID Token'] : configuration.Token) ?? '');
      if (type !== 'OAuth2') throw Error(`${name} is of the type ${type}, which is not known`);
      const key = keyOf(name, configuration), { resolve } = options; let found = kept.get(key);
      if (found && found.until - 10000 < now()) {
        if (found.refresh) try { const fresh = await ask(name, configuration, { grant_type: 'refresh_token', refresh_token: found.refresh }, options); found = { ...fresh, refresh: fresh.refresh ?? found.refresh }; } catch { found = undefined; } else found = undefined;
      }
      if (!found) {
        if (configuration['Acquire Automatically'] === false && !options.ask) throw Error(`There is no token for ${name} yet; get one with Acquire or refresh Auth token`);
        if (grant === 'Client Credentials') found = await ask(name, configuration, { grant_type: 'client_credentials' }, options);
        else if (grant === 'Password') found = await ask(name, configuration, { grant_type: 'password', username: resolve(configuration.Username ?? ''), password: resolve(configuration.Password ?? '') }, options);
        else throw Error(grant ? `The grant type ${grant} of ${name} is not supported yet; Client Credentials and Password are` : `The configuration ${name} names no Grant Type`);
      }
      kept.set(key, found); const wantsId = kind === 'idToken' || configuration['Use ID Token'] === true; if (wantsId && !found.id) throw Error(`The server gave no ID token for ${name}`);
      return wantsId ? found.id : found.access;
    },
  };
}

module.exports = { createAuthorization, namesIn };
