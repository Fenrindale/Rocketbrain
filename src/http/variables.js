'use strict';

const crypto = require('node:crypto');
const { queryPath } = require('./json-path');

// The variables between {{ and }}. A name is a path into the values of the environment, of the scripts, of the file and of the
// request, the first of them before the others. Names that start with $ make their value anew.

const template = /\{\{[ \t]*([^\r\n]*?)[ \t]*\}\}/gu;
const letters = 'abcdefghijklmnopqrstuvwxyz', digits = '0123456789';
const drawn = (from, length) => Array.from({ length }, () => from[crypto.randomInt(from.length)]).join('');
const pick = list => list[crypto.randomInt(list.length)];
const words = {
  first: ['Ada', 'Ben', 'Clara', 'Dara', 'Emil', 'Freya', 'Gus', 'Hana', 'Ivo', 'June', 'Kai', 'Lena', 'Milo', 'Nora', 'Otis', 'Pia', 'Rosa', 'Sami', 'Tess', 'Yuri'],
  last: ['Ashby', 'Birch', 'Calder', 'Dunmore', 'Ellery', 'Fenwick', 'Garnet', 'Holloway', 'Ingram', 'Keats', 'Lindqvist', 'Marlow', 'Norwood', 'Pemberton', 'Quill', 'Rowan', 'Sefton', 'Thorne', 'Underhill', 'Wren'],
  city: ['Alderport', 'Brightwater', 'Cedar Falls', 'Dunhaven', 'Eastmoor', 'Fairbrook', 'Glenfield', 'Harborview', 'Kingsdale', 'Lakemont', 'Northgate', 'Oakridge'], country: ['Brazil', 'Canada', 'Denmark', 'Finland', 'India', 'Japan', 'Kenya', 'Korea', 'Norway', 'Portugal', 'Spain', 'Vietnam'],
  street: ['Alder Street', 'Birch Lane', 'Canal Road', 'Dock Street', 'Elm Avenue', 'Forge Lane', 'Garden Road', 'Hill Street', 'Mill Lane', 'Orchard Way', 'Quay Road', 'Station Road'],
  noun: ['amber', 'anchor', 'basin', 'beacon', 'cinder', 'compass', 'ember', 'harbor', 'lantern', 'maple', 'meadow', 'orbit', 'pebble', 'quarry', 'ribbon', 'signal', 'summit', 'thicket', 'timber', 'willow'],
  color: ['amber', 'black', 'blue', 'coral', 'green', 'indigo', 'ivory', 'olive', 'orange', 'red', 'teal', 'white'], trade: ['Analytics', 'Foods', 'Freight', 'Instruments', 'Labs', 'Logistics', 'Press', 'Robotics', 'Systems', 'Textiles', 'Works'],
  product: ['Chair', 'Clock', 'Desk', 'Jacket', 'Keyboard', 'Kettle', 'Lamp', 'Mirror', 'Notebook', 'Shelf', 'Speaker', 'Table'], job: ['Analyst', 'Architect', 'Designer', 'Editor', 'Engineer', 'Librarian', 'Planner', 'Surveyor', 'Teacher', 'Translator'],
};
const top = word => word[0].toUpperCase() + word.slice(1), whole = (from = 0, to = 1000) => { if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from) throw Error('needs two whole numbers, the smaller one first'); return crypto.randomInt(from, to); };
const size = value => { if (!Number.isInteger(value) || value < 1 || value > 100000) throw Error('needs a length of one or more'); return value; };
const sentence = () => `${top(Array.from({ length: 4 + crypto.randomInt(5) }, () => pick(words.noun)).join(' '))}.`, account = () => `${pick(words.first)}.${pick(words.last)}${crypto.randomInt(100)}`.toLowerCase();
const random = {
  uuid: () => crypto.randomUUID(), integer: whole, alphabetic: length => drawn(letters + letters.toUpperCase(), size(length)), alphanumeric: length => drawn(letters + letters.toUpperCase() + digits + '_', size(length)), hexadecimal: length => drawn(`${digits}abcdef`, size(length)),
  float: (from = 0, to = 1000) => { if (!(to > from)) throw Error('needs two numbers, the smaller one first'); return from + crypto.randomInt(2 ** 47) / 2 ** 47 * (to - from); }, email: () => `${account()}@example.com`,
  'name.firstName': () => pick(words.first), 'name.lastName': () => pick(words.last), 'name.fullName': () => `${pick(words.first)} ${pick(words.last)}`, 'name.name': () => `${pick(words.first)} ${pick(words.last)}`, 'name.username': account, 'name.title': () => `${pick(['Chief', 'Junior', 'Lead', 'Senior'])} ${pick(words.job)}`,
  'address.city': () => pick(words.city), 'address.cityName': () => pick(words.city), 'address.country': () => pick(words.country), 'address.streetName': () => pick(words.street), 'address.streetAddress': () => `${1 + crypto.randomInt(200)} ${pick(words.street)}`, 'address.zipCode': () => drawn(digits, 5), 'address.buildingNumber': () => String(1 + crypto.randomInt(200)),
  'address.fullAddress': () => `${1 + crypto.randomInt(200)} ${pick(words.street)}, ${pick(words.city)} ${drawn(digits, 5)}`, 'address.latitude': () => (crypto.randomInt(180001) / 1000 - 90).toFixed(4), 'address.longitude': () => (crypto.randomInt(360001) / 1000 - 180).toFixed(4),
  'company.name': () => `${pick(words.last)} ${pick(words.trade)}`, 'company.industry': () => pick(words.trade), 'company.profession': () => pick(words.job), 'commerce.productName': () => `${top(pick(words.color))} ${pick(words.product)}`, 'commerce.price': () => (crypto.randomInt(100, 100000) / 100).toFixed(2), 'commerce.department': () => pick(words.trade), 'commerce.color': () => pick(words.color),
  'color.name': () => pick(words.color), 'color.hex': () => `#${drawn(`${digits}abcdef`, 6)}`, 'bool.bool': () => crypto.randomInt(2) === 1, 'number.digit': () => drawn(digits, 1), 'number.randomDigit': () => crypto.randomInt(10), 'number.randomNumber': () => crypto.randomInt(1, 2 ** 31), 'phoneNumber.phoneNumber': () => `555-${drawn(digits, 4)}`, 'phoneNumber.cellPhone': () => `555-${drawn(digits, 3)}-${drawn(digits, 4)}`,
  'internet.emailAddress': () => `${account()}@example.com`, 'internet.safeEmailAddress': () => `${account()}@example.com`, 'internet.domainName': () => `${pick(words.noun)}.example.com`, 'internet.url': () => `https://${pick(words.noun)}.example.com`, 'internet.uuid': () => crypto.randomUUID(), 'internet.password': () => drawn(letters + letters.toUpperCase() + digits, 12), 'internet.slug': () => `${pick(words.noun)}-${pick(words.noun)}`,
  'internet.ipV4Address': () => Array.from({ length: 4 }, () => crypto.randomInt(1, 255)).join('.'), 'internet.macAddress': () => Array.from({ length: 6 }, () => drawn(`${digits}abcdef`, 2)).join(':'), 'lorem.word': () => pick(words.noun), 'lorem.words': () => Array.from({ length: 3 }, () => pick(words.noun)).join(' '), 'lorem.sentence': sentence, 'lorem.paragraph': () => Array.from({ length: 4 }, sentence).join(' '), 'lorem.character': () => drawn(letters, 1),
  'code.isbn13': () => { const body = `978${drawn(digits, 9)}`, sum = [...body].reduce((all, digit, index) => all + digit * (index % 2 ? 3 : 1), 0); return body + (10 - sum % 10) % 10; }, 'crypto.md5': () => drawn(`${digits}abcdef`, 32), 'crypto.sha1': () => drawn(`${digits}abcdef`, 40), 'crypto.sha256': () => drawn(`${digits}abcdef`, 64), 'crypto.sha512': () => drawn(`${digits}abcdef`, 128),
};
const moments = { uuid: random.uuid, timestamp: () => Math.floor(Date.now() / 1000), isoTimestamp: () => new Date().toISOString(), randomInt: () => crypto.randomInt(1000) };
const dynamicNames = [...Object.keys(moments).map(name => `$${name}`), ...Object.keys(random).map(name => `$random.${name}`), '$projectRoot', '$historyFolder'];

// The value of a name that starts with $; `places` gives the folders and `env` the variables of the system.
function dynamicValue(text, { places = {}, env = process.env } = {}) {
  const token = /^\$auth\.(token|idToken)\(\s*["']([^"']+)["']\s*\)$/u.exec(text); if (token) { const value = places.tokens?.get(`${token[1]} ${token[2]}`); return value === undefined ? undefined : { value }; }
  const found = /^\$([\w.]+)\s*(?:\((.*)\))?$/u.exec(text); if (!found) return undefined;
  const [, name, given] = found;
  if (name.startsWith('env.')) { const key = name.slice(4), same = Object.keys(env).find(item => item === key) ?? (process.platform === 'win32' ? Object.keys(env).find(item => item.toUpperCase() === key.toUpperCase()) : undefined); return same === undefined ? undefined : { value: env[same] }; }
  if (name === 'projectRoot' || name === 'historyFolder') return places[name] === undefined ? undefined : { value: places[name] };
  const make = name.startsWith('random.') ? random[name.slice(7)] : moments[name]; if (!make || name.startsWith('random.') && !Object.hasOwn(random, name.slice(7)) || !name.startsWith('random.') && !Object.hasOwn(moments, name)) return undefined;
  let values = []; if (given?.trim()) try { values = JSON.parse(`[${given.replace(/'([^']*)'/gu, '"$1"')}]`); } catch { return { error: `${text}: the values in brackets cannot be read` }; }
  try { return { value: make(...values) }; } catch (error) { return { error: `${text} ${error.message}` }; }
}

const textOf = value => typeof value === 'string' ? value : value === undefined ? '' : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
const isDynamic = name => /^\$[A-Za-z]/u.test(name);
const merge = ({ request, file, global, environment } = {}) => ({ ...request, ...file, ...global, ...environment });

// Puts values into texts. `kept` remembers what a name with $ gave at its place, so a script and the request see the same value.
function createResolver({ scopes = {}, places, env, iteration = 0, kept = {} } = {}) {
  const state = { missing: new Set(), errors: [], lengths: [], values: [] }, opened = new Map();
  let all = merge(scopes);
  const own = (value, depth, at) => typeof value === 'string' && value.includes('{{') ? fill(value, depth + 1, at, false) : value;
  const lookup = (name, depth, at) => {
    if (isDynamic(name)) {
      if (Object.hasOwn(kept, at)) return { value: kept[at] };
      const found = dynamicValue(name, { places, env }); if (found?.error) { state.errors.push(found.error); return undefined; }
      if (!found) return undefined; kept[at] = found.value; return found;
    }
    let found; try { found = queryPath(all, name); } catch (error) { state.errors.push(error.message); return undefined; }
    if (!found.found) return undefined;
    if (!found.many && typeof found.value === 'string' && found.value.includes('{{')) {
      if (depth > 8) { state.errors.push(`${name} names itself`); return undefined; }
      if (!opened.has(name)) opened.set(name, own(found.value, depth, `${name}=`)); return { value: opened.get(name) };
    }
    return { value: found.value, list: Array.isArray(found.value) };
  };
  const fill = (text, depth, at, top = true) => { let index = 0; return text.replace(template, (whole, name) => {
    const found = name ? lookup(name, depth, `${at}:${index++}`) : undefined;
    if (!found) { state.missing.add(name); if (top) state.values.push(null); return whole; }
    let { value } = found;
    if (found.list) { state.lengths.push({ name, length: value.length }); if (iteration >= value.length) { if (top) state.values.push(null); return ''; } value = own(value[iteration], depth, `${at}:${index}`); }
    if (top) state.values.push(value);
    return textOf(value);
  }); };
  return {
    state, kept, text: (text, at = 'text') => fill(String(text), 0, at),
    // The same without a trace: for a script that only looks.
    look: (text, at = 'text') => { const { missing, errors, lengths, values } = state; Object.assign(state, { missing: new Set(), errors: [], lengths: [], values: [] }); try { return fill(String(text), 0, at); } finally { Object.assign(state, { missing, errors, lengths, values }); } },
    // The value of a variable that names others.
    open: (value, name) => { if (!opened.has(name)) opened.set(name, fill(value, 1, `${name}=`, false)); return opened.get(name); },
    change: next => { scopes = { ...scopes, ...next }; all = merge(scopes); opened.clear(); },
    // How many requests the lists in the texts ask for; undefined without a list.
    get times() { return state.lengths.length ? Math.min(...state.lengths.map(item => item.length)) : undefined; },
  };
}

// The names in a text, with their places: for the editor.
function templatesOf(text) {
  return [...text.matchAll(template)].map(found => { const start = found.index + found[0].indexOf(found[1], 2); return { name: found[1], start, end: start + found[1].length, from: found.index, to: found.index + found[0].length }; });
}

module.exports = { createResolver, dynamicNames, dynamicValue, isDynamic, merge, templatesOf, textOf };
