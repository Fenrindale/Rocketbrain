'use strict';

const { parseExpression } = require('./probe-expression');

function optionalText(text, label, maximum) {
  if (text === undefined) return '';
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > maximum ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) {
    throw Error(label + ' is too long or contains unsupported characters.');
  }
  return text.trim() ? text : '';
}

function logParts(message) {
  const parts = [];
  let start = 0, expressions = 0;
  for (let index = 0; index < message.length; index++) {
    const char = message[index];
    if (char !== '{' && char !== '}') continue;
    parts.push(message.slice(start, index));
    if (message[index + 1] === char) {
      parts.push(char);
      start = ++index + 1;
      continue;
    }
    if (char === '}' || ++expressions > 8) throw Error('Use {scalar expression} in log messages and double braces for literal braces.');
    let end = index + 1, quoted = false;
    for (; end < message.length; end++) {
      if (message[end] === "'") quoted = !quoted;
      if (!quoted && message[end] === '}') break;
    }
    if (end === message.length) throw Error('Close the scalar expression in the log message.');
    const expression = message.slice(index + 1, end).trim();
    parseExpression(expression);
    parts.push({ expression });
    start = end + 1;
    index = end;
  }
  parts.push(message.slice(start));
  return parts;
}

function breakpointProperties({ condition, hitCondition, logMessage } = {}) {
  condition = optionalText(condition, 'Oracle breakpoint condition', 1024).trim();
  if (condition) parseExpression(condition);
  hitCondition = optionalText(hitCondition, 'Oracle breakpoint pass count', 32).trim();
  if (hitCondition && (!/^[1-9][0-9]*$/u.test(hitCondition) || !Number.isSafeInteger(Number(hitCondition)))) {
    throw Error('Enter a positive whole number of hits.');
  }
  logMessage = optionalText(logMessage, 'Oracle breakpoint log message', 1024);
  if (/[\r\n]/u.test(logMessage)) throw Error('Enter a single-line Oracle breakpoint log message.');
  return { condition, hitCount: Number(hitCondition) || 1, logMessage, parts: logMessage ? logParts(logMessage) : [] };
}

async function breakpointOutcome(point, evaluate) {
  point.hits = (point.hits + 1) % point.properties.hitCount;
  if (point.hits !== 0) return { suspend: false };
  const { condition, logMessage, parts } = point.properties;
  if (condition) {
    const result = await evaluate(condition);
    if (result.type !== 'BOOLEAN' || result.kind !== 'null' &&
        (result.kind !== 'value' || !['TRUE', 'FALSE'].includes(result.value))) {
      throw Error('Use a Boolean Oracle breakpoint condition.');
    }
    if (result.kind === 'null' || result.value === 'FALSE') return { suspend: false };
  }
  if (!logMessage) return { suspend: true };
  let output = '';
  for (const part of parts) {
    if (typeof part === 'string') {
      output += part;
      continue;
    }
    const result = await evaluate(part.expression);
    if (result.kind !== 'null' && (result.kind !== 'value' || typeof result.value !== 'string')) {
      throw Error('An Oracle breakpoint log value is unavailable.');
    }
    output += result.kind === 'null' ? 'NULL' : result.value.slice(0, 1024) + (result.value.length > 1024 ? '…' : '');
  }
  return { suspend: false, output: output.replace(/[\u0000-\u001f\u007f]/gu, ' ') };
}

module.exports = { breakpointProperties, breakpointOutcome };
