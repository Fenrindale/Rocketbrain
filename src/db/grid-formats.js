'use strict';
// Settings > Database > Data Editor and Viewer: Custom Number Formats and Custom Date/Time Formats. The patterns are those of the Java classes
// that the page links to (DecimalFormat, SimpleDateFormat). They are read here once and go to the grid as plain data; the two functions that draw
// a value stand in src/ui/results.js word by word, because the page of a result loads one script (test/grid-formats.test.js compares them).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MAX_PATTERN = 100;

// The digits after the point are those of the value whatever the pattern says, as in the original grid. Undefined for what is no number.
function formattedNumber(format, value) {
  const text = Object.is(value, -0) ? '-0' : String(value);
  if (/^[+-]?inf(?:inity)?$/iu.test(text)) return (text[0] === '-' ? '-' : '') + format.infinity;
  if (/^nan$/iu.test(text)) return format.nan;
  const parts = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/iu.exec(text);
  if (!parts || !parts[2] && !parts[3]) return undefined;
  let whole = parts[2], rest = parts[3] ?? '';
  const shift = Number(parts[4] ?? 0) + format.shift;
  if (shift > 0) { rest = rest.padEnd(shift, '0'); whole += rest.slice(0, shift); rest = rest.slice(shift); }
  if (shift < 0) { whole = whole.padStart(-shift, '0'); rest = whole.slice(shift) + rest; whole = whole.slice(0, shift); }
  whole = whole.replace(/^0+/u, '').padStart(format.least, '0');
  if (!whole && !rest) whole = '0';
  if (format.group) whole = whole.replace(new RegExp('\\B(?=(?:\\d{' + format.size + '})+$)', 'gu'), () => format.group);
  const [before, after] = parts[1] === '-' ? format.negative : format.positive;
  return before + whole + (rest ? format.decimal + rest : '') + after;
}

// A date or time as the database writes it. Undefined where it is none, as 0000-00-00 or a TIME of 100 hours, and where the pattern asks for a part
// that the value does not have.
function formattedTime(format, value) {
  const parts = /^(?:(\d{4})-(\d\d)-(\d\d)(?:[ T]|$))?(?:(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?)?(?: ?(Z|UTC|[+-]\d\d(?::?\d\d)?))?$/u.exec(value);
  if (!parts || !parts[1] && !parts[4]) return undefined;
  const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(part => part === undefined ? undefined : Number(part));
  const date = parts[1] && new Date(Date.UTC(2000, 0, 1));
  if (date) {
    date.setUTCFullYear(year, month - 1, day);
    if (year === 0 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  }
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  const zone = parts[8] === undefined ? undefined : /^[+-]/u.test(parts[8]) ? parts[8].replace(':', '').padEnd(5, '0') : '+0000';
  const pad = (number, count) => number === undefined ? undefined : String(number).padStart(count, '0');
  const named = (names, at, count) => count > 3 ? names[at] : names[at].slice(0, 3);
  const offset = (count, zero) => zone === undefined ? undefined : zero && zone.slice(1) === '0000' ? 'Z'
    : count === 1 && zone.endsWith('00') ? zone.slice(0, 3) : count === 3 ? zone.slice(0, 3) + ':' + zone.slice(3) : zone;
  const field = {
    y: count => year === undefined ? undefined : count === 2 ? pad(year % 100, 2) : pad(year, count),
    M: count => month === undefined ? undefined : count < 3 ? pad(month, count) : named(format.months, month - 1, count),
    d: count => pad(day, count), D: count => date && pad(Math.round((date - new Date(date).setUTCMonth(0, 1)) / 86400000) + 1, count),
    E: count => date && named(format.days, date.getUTCDay(), count), G: () => date && 'AD',
    H: count => pad(hour, count), k: count => pad(hour === 0 ? 24 : hour, count), K: count => hour === undefined ? undefined : pad(hour % 12, count),
    h: count => hour === undefined ? undefined : pad(hour % 12 || 12, count), a: () => hour === undefined ? undefined : hour < 12 ? 'AM' : 'PM',
    m: count => pad(minute, count), s: count => hour === undefined ? undefined : pad(second ?? 0, count),
    S: count => hour === undefined ? undefined : (parts[7] ?? '').padEnd(9, '0').slice(0, count),
    Z: () => offset(2, false), X: count => offset(count, true), x: count => offset(count, false),
    z: () => zone === undefined ? undefined : zone.slice(1) === '0000' ? 'UTC' : 'GMT' + offset(3, false)
  };
  let result = '';
  for (const part of format.parts) {
    const shown = typeof part === 'string' ? part : field[part[0]](part[1]);
    if (shown === undefined) return undefined;
    result += shown;
  }
  return result;
}

const invalid = text => Error('Invalid pattern: ' + text);

/** Reads a number pattern that is written with the two separators of the page. */
function numberPattern(pattern, decimal, group) {
  if (pattern.length > MAX_PATTERN) throw invalid('it is too long.');
  const sections = [{ before: '', digits: '', after: '', shift: 0 }];
  let isQuoted = false;
  for (let at = 0; at < pattern.length; at++) {
    const section = sections.at(-1), ch = pattern[at], add = text => { section[section.digits ? 'after' : 'before'] += text; };
    if (ch === "'") {
      if (pattern[at + 1] === "'") { add("'"); at++; } else isQuoted = !isQuoted;
    } else if (isQuoted) add(ch);
    else if (ch === '#' || ch === '0' || ch === decimal || ch === group) {
      if (section.after) throw invalid(`${ch} stands behind the text that follows the number.`);
      section.digits += ch;
    } else if (ch === ';' && sections.length === 1) sections.push({ before: '', digits: '', after: '', shift: 0 });
    else {
      if (ch === '%' || ch === '\u2030') section.shift = ch === '%' ? 2 : 3;
      if (section.digits && !section.after && /^E0/u.test(pattern.slice(at))) throw invalid('an exponent is not supported.');
      add(ch);
    }
  }
  if (isQuoted) throw invalid("a ' is missing at the end.");
  const [positive, negative] = sections, pieces = positive.digits.split(decimal);
  const example = `#${group}##0${decimal}00`, groups = pieces[0].split(group);
  if (pieces.length > 2) throw invalid(`there are several decimal separators. Write it like ${example}.`);
  if (!/[#0]/u.test(positive.digits) || !/^#*0*$/u.test(groups.join('')) || pieces[1] && !/^0*#*$/u.test(pieces[1]) || groups.length > 1 && !groups.at(-1)) {
    throw invalid(`write it like ${example}.`);
  }
  // As in Java, #.## stands for 0.## and # alone shows no zero before the point.
  const least = groups.join('').replaceAll('#', '').length || (pieces.length === 2 && !pieces[1].includes('0') ? 1 : 0);
  return { least, size: groups.at(-1).length, isGrouped: groups.length > 1, shift: positive.shift,
    positive: [positive.before, positive.after], negative: negative ? [negative.before, negative.after] : ['-' + positive.before, positive.after],
    digits: [pieces[1]?.replaceAll('#', '').length ?? 0, pieces[1]?.length ?? 0] };
}

const LETTERS = 'yMdDEGHkKhamsSZXxz';
/** Reads a date pattern: its texts, and [letter, count] for each field. */
function timePattern(pattern) {
  if (!pattern.trim()) throw invalid('it is empty.');
  if (pattern.length > MAX_PATTERN) throw invalid('it is too long.');
  const parts = [], add = text => { if (typeof parts.at(-1) === 'string') parts[parts.length - 1] += text; else parts.push(text); };
  for (let at = 0; at < pattern.length; at++) {
    const ch = pattern[at];
    if (ch === "'") {
      if (pattern[at + 1] === "'") { add("'"); at++; continue; }
      let end = at + 1, text = '';
      for (; end < pattern.length && (pattern[end] !== "'" || pattern[end + 1] === "'"); end++) { text += pattern[end]; if (pattern[end] === "'") end++; }
      if (end >= pattern.length) throw invalid("a ' is missing at the end.");
      add(text); at = end;
    } else if (/[A-Za-z]/u.test(ch)) {
      // Y is the year of the week and L the month alone in Java; y and M are meant nearly always.
      const letter = ch === 'L' ? 'M' : ch;
      if (!LETTERS.includes(letter)) throw invalid(`the letter ${ch} has no meaning here${ch === 'Y' || ch === 'u' ? '. Use y for the year' : ''}.`);
      let count = 1;
      while (pattern[at + 1] === ch) { count++; at++; }
      if (letter === 'S' && count > 9 || (letter === 'X' || letter === 'x') && count > 3) throw invalid(`there are too many ${ch}.`);
      parts.push([letter, count]);
    } else add(ch);
  }
  return parts;
}

/** The first character, for a separator is one. */
const separator = value => typeof value === 'string' ? [...value][0] ?? '' : '';
const TIMES = { datetime: ['dateTimePattern', 'yyyy-MM-dd HH:mm:ss'], datetimeZone: ['dateTimeZonePattern', 'yyyy-MM-dd HH:mm:ss Z'], time: ['timePattern', 'HH:mm:ss'],
  timeZone: ['timeZonePattern', 'HH:mm:ss Z'], date: ['datePattern', 'yyyy-MM-dd'] };

/** The name of a time zone as the settings have it, or nothing when there is none of that name. */
function knownZone(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 100) return undefined;
  try { return new Intl.DateTimeFormat('en-US', { timeZone: name.trim() }).resolvedOptions().timeZone; } catch { return undefined; }
}
const clocks = new Map();
/** A moment that has an offset, as the clocks of a time zone show it. Everything else stays as it is. The page has the same function (src/ui/results.js). */
function zonedTime(value, zone) {
  const parts = /^(\d{4})-(\d\d)-(\d\d)([ T])(\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?( ?)(Z|UTC|([+-])(\d\d)(?::?(\d\d))?)$/u.exec(value);
  if (!parts) return value;
  const [, year, month, day, mark, hour, minute, second, rest = '', space, , sign, hours = 0, minutes = 0] = parts;
  const at = new Date(Date.UTC(2000, 0, 1)); at.setUTCFullYear(Number(year), month - 1, Number(day)); at.setUTCHours(Number(hour), minute - (sign === '-' ? -1 : 1) * (hours * 60 + Number(minutes)), Number(second ?? 0));
  if (!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', era: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset' }));
  const field = Object.fromEntries(clocks.get(zone).formatToParts(at).map(part => [part.type, part.value])), offset = /[+-]\d\d:\d\d/u.exec(field.timeZoneName)?.[0] ?? '+00:00';
  if (field.era !== 'AD') return value;
  return field.year.padStart(4, '0') + '-' + field.month + '-' + field.day + mark + field.hour + ':' + field.minute + (second === undefined ? '' : ':' + field.second) + rest + space + offset;
}

/** What the page says, ready for the grid. `get(name, default)` reads a setting. Undefined when the values stay as they come. */
function gridFormats(get) {
  const formats = {}, decimal = separator(get('decimalSeparator', '.')) || '.';
  const isGrouped = get('groupingSeparatorEnabled', false) === true, group = isGrouped ? separator(get('groupingSeparator', '')) : '';
  const word = (name, usual) => { const value = get(name, usual); return typeof value === 'string' && value.length <= MAX_PATTERN ? value : usual; };
  const infinity = word('infinity', 'Infinity'), nan = word('nan', 'NaN'), pattern = get('numberPatternEnabled', false) === true ? word('numberPattern', '') : '';
  let number = { least: 1, size: 3, shift: 0, positive: ['', ''], negative: ['-', ''], group };
  if (pattern) {
    const symbol = group || (decimal === ',' ? '.' : ',');
    // A pattern that cannot be read leaves the numbers alone.
    try { const { isGrouped: groups, digits, ...read } = numberPattern(pattern, decimal, symbol); number = { ...read, group: groups ? symbol : '' }; } catch { number = undefined; }
  }
  if (number && (pattern || group || decimal !== '.' || infinity !== 'Infinity' || nan !== 'NaN')) formats.number = { ...number, decimal, infinity, nan };
  for (const [kind, [name, usual]] of Object.entries(TIMES)) {
    if (get(name + 'Enabled', false) !== true) continue;
    try { formats[kind] = { parts: timePattern(word(name, usual)), months: MONTHS, days: DAYS }; } catch { /* It stays as it comes. */ }
  }
  const zone = knownZone(get('timeZone', ''));
  if (zone) formats.timeZoneName = zone;
  return Object.keys(formats).length ? formats : undefined;
}

/** What the page shows beside a pattern: { text } or { problem }. */
function formatSample({ kind, pattern, decimal, group } = {}, now = new Date()) {
  try {
    if (typeof pattern !== 'string') throw invalid('it is no text.');
    if (kind === 'number') {
      const point = separator(decimal) || '.', symbol = separator(group) || (point === ',' ? '.' : ',');
      const read = pattern ? numberPattern(pattern, point, symbol) : { least: 1, size: 3, isGrouped: Boolean(separator(group)), shift: 0, positive: ['', ''], negative: ['-', ''], digits: [0, 3] };
      const digits = '123'.slice(0, read.digits[1]).padEnd(read.digits[0], '0');
      // The pattern multiplies for %, and its digits count behind the point it moved.
      const value = read.shift ? '1.23' : `123456789${digits && '.' + digits}`;
      return { text: formattedNumber({ ...read, group: read.isGrouped ? symbol : '', decimal: point, infinity: '', nan: '' }, value) };
    }
    if (!TIMES[kind]) throw invalid('its kind is unknown.');
    const pad = (value, count = 2) => String(value).padStart(count, '0'), offset = -now.getTimezoneOffset(), minutes = Math.abs(offset);
    const day = `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
    const zone = `${offset < 0 ? '-' : '+'}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    const value = { date: day, time, timeZone: time + zone, datetime: `${day} ${time}`, datetimeZone: `${day} ${time}${zone}` }[kind];
    const text = formattedTime({ parts: timePattern(pattern), months: MONTHS, days: DAYS }, value);
    if (text === undefined) throw invalid(`it asks for a part that a ${{ date: 'date', time: 'time', timeZone: 'time', datetime: 'datetime without a time zone', datetimeZone: 'datetime' }[kind]} does not have.`);
    return { text };
  } catch (error) { return { problem: error.message }; }
}

module.exports = { formatSample, formattedNumber, formattedTime, gridFormats, knownZone, numberPattern, timePattern, zonedTime };
