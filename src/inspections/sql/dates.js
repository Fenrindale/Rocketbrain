'use strict';

// Dates and times that do not exist, in DATE '…', TIME '…', TIMESTAMP '…' and {d '…'}. As in the original each wrong number is a place of its own, and the numbers count in their order, whatever stands
// between them: the second one of a date is its month. PostgreSQL is left out: there the original only doubts words, and doubts UTC and Europe/Berlin, too.

const DAY_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = year => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
// '&day', '${day}', ':day' and '2026-%' get their numbers later, or have none to check.
const LATER = /[&%?$#@{}[\]<>]|:\s*[A-Za-z_]/u;

const SqlDtInspection = {
  dialects: ['mysql', 'mariadb', 'oracle', 'h2'],
  check({ model, dialect, report }) {
    for (const { token, type, start } of model.all('literal')) {
      if (!['DATE', 'TIME', 'TIMESTAMP'].includes(type) || token.kind !== 'string' || !token.inside || token.prefix === 'Q' && dialect !== 'oracle') continue;
      // Only H2 of these four takes TIMESTAMP WITH TIME ZONE '…'.
      const [from, to] = token.inside, text = model.text.slice(from, to); if (LATER.test(text) || dialect !== 'h2' && /\sZONE\b/iu.test(model.text.slice(start, token.start))) continue;
      const reader = new Moment(text, model, (first, last, message) => report([from + first, from + last], message)); if (type === 'DATE') reader.date(); else if (type === 'TIME') reader.time(); else reader.timestamp();
    }
  }
};

class Moment {
  /** tell(start, end, message): places in the text. numbers: { start, end, value }, before and behind: what stands there up to the next number. */
  constructor(text, { dialect, isMysql }, tell) {
    this.text = text; this.tell = tell; this.isMysql = isMysql; this.isOracle = dialect === 'oracle'; this.isH2 = dialect === 'h2'; let last;
    this.numbers = Array.from(text.matchAll(/\d+/gu), ({ 0: digits, index }) => ({ start: index, end: index + digits.length, value: Number(digits), before: '', behind: '' })); for (const number of this.numbers) { number.before = text.slice(last?.end ?? 0, number.start); if (last) last.behind = number.before; last = number; } if (last) last.behind = text.slice(last.end);
  }
  /** MySQL reads one number, alone or with a point behind it, as a whole date or time. */
  get isJoined() { const [first] = this.numbers; return this.isMysql && first !== undefined && /^\s*$/u.test(first.before) && (first.behind.startsWith('.') || this.numbers.length === 1 && /^\s*$/u.test(first.behind)); }
  /** Tells about a number that is not between two others. */
  check(number, least, most, message) { if (number && (number.value < least || number.value > most)) this.tell(number.start, number.end, message(number.value)); }
  /** Two digits of a joined number, counted from its end. */
  digits(number, from, to = 0) { const start = number.end - from, end = number.end - to; return { start, end, value: Number(this.text.slice(start, end)) }; }

  date() {
    if (this.isJoined) {
      // 2026.12.31 is right, too, although the original takes the year for a joined date.
      const [number] = this.numbers, length = number.end - number.start; if (number.behind.startsWith('.')) return;
      if (length === 6 || length === 8) this.days(Number(this.text.slice(number.start, number.end - 4)), this.digits(number, 4, 2), this.digits(number, 2)); else this.tell(number.start, number.end, 'A date in one number has six or eight digits, as 261231 or 20261231.'); return;
    }
    const [year, month, day] = this.numbers; this.year(year); this.days(year?.value, month, day);
  }
  year(number) {
    if (!number || this.isH2) return; const isBefore = number.before.endsWith('-'), value = isBefore ? -number.value : number.value, least = this.isOracle ? -4712 : -9999;
    if (value < least || value > 9999) this.tell(number.start - (isBefore && this.isOracle ? 1 : 0), number.end, `The year ${value} is not between ${least} and 9999.`);
  }
  /** year is undefined where the length of the month does not count. */
  days(year, month, day) {
    this.check(month, 1, 12, value => `There is no month ${value}: a date is written as year-month-day.`); const length = year === undefined ? 31 : month?.value === 2 && !isLeap(year) ? 28 : DAY_LENGTHS[month?.value - 1] ?? 31;
    this.check(day, 1, length, value => `There is no day ${value} in ${length < 31 ? 'this' : 'a'} month.`);
  }

  time() {
    // With a date before it MySQL takes only the time.
    if (/^\s*\d+[-/]\d+[-/]\d+[\sT]+\d/u.test(this.text)) return;
    if (this.isJoined) { const [number, part] = this.numbers, length = number.end - number.start; if (length < 12) this.clock({ start: number.start, end: Math.max(number.start, number.end - 4), value: length > 4 ? Number(this.text.slice(number.start, number.end - 4)) : 0 }, length > 2 ? this.digits(number, Math.min(length, 4), 2) : undefined, this.digits(number, Math.min(length, 2)), part, 838); return; }
    // The days before the hours are a thing of MySQL, and so are more hours than a day has.
    const hasDays = this.isMysql && this.numbers.length > 1 && /^\s+$/u.test(this.numbers[0].behind), [hour, minute, second, part] = hasDays ? this.numbers.slice(1) : this.numbers; this.clock(hour, minute, second, part, this.isMysql ? 838 - (hasDays ? this.numbers[0].value * 24 : 0) : this.isOracle ? 23 : Infinity);
  }
  /** part: the number behind the second. */
  clock(hour, minute, second, part, most) {
    this.check(hour, 0, most, value => `The hours go up to ${Math.max(0, most)}, not to ${value}.`); if (this.isMysql && !this.hasDate && hour?.value > most) return;
    // 10::60 has a slip there, no minute; MySQL looks at it all the same, but not at the second of 10:00:-60.
    for (const [number, name] of [[minute, 'minute'], [second, 'second']]) if (this.isH2 || this.isMysql && number === minute || !/:\s*[^\w\s]$/u.test(number?.before)) this.check(number, 0, 59, value => `There is no ${name} ${value}.`);
    if (!part || !(part.before === '.' || part.before === ',' && this.isMysql)) return; if (this.isMysql) { if (part.value > 999999) this.tell(part.start, part.end, 'Only six digits behind the second are kept, the others are rounded.'); }
    else if (this.isH2 && !this.hasDate) this.tell(part.start, part.end, 'The type TIME keeps no parts of a second unless it gets a precision.'); else if (this.isOracle && this.hasDate && part.value > 999999999) this.tell(part.start, part.end, 'A second has nine digits behind the point at most.');
  }

  timestamp() {
    this.hasDate = true;
    // The original also doubts the date of a joined number, but at the wrong digits.
    if (this.isJoined) { const [number, part] = this.numbers, length = number.end - number.start; if (length === 12 || length === 14) this.clock(undefined, this.digits(number, 4, 2), this.digits(number, 2), part, 23); return; }
    const [year, month, day, hour, minute, second, part] = this.numbers; this.year(year); this.days(undefined, month, day); if (!hour) return;
    // Only some signs may stand between a date and its time.
    if (this.isMysql && /^[-\s]*[.,:/+]|\+$/u.test(day.behind)) return; if (this.isH2) { if (/^\s+$/u.test(day.behind) && minute?.behind) this.clock(undefined, minute, second, part, 23); return; } this.clock(hour, minute, second, part, 23);
  }
}

module.exports = { SqlDtInspection };
