'use strict';

// Cases for the layout of Java (runtime/java-layout), run by the JDK of the Java engine. They need ROCKETBRAIN_ENGINE_EXTENSION, the folder of an installed
// Rocketbrain extension. All cases of the process of node share one process of Java.

const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readBundledEngine } = require('../../src/java/bundled-engine');
const { JavaLayout, applyEdits } = require('../../src/java/java-layout');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), skip = engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION';
let shared;
/** The layout of these tests; it ends with the last of them. */
const layout = () => shared ??= new JavaLayout({ engine, storage: path.join(os.tmpdir(), 'rb-java-layout-classes'), limit: 60_000 });
test.after(() => shared?.dispose());

/** The text laid out: style as in rocketbrain.java.codeStyle; between « and » stands what may change, without them all of it. */
async function laidOut(code, style = {}, level) {
  const ranges = []; let text = ''; for (const part of code.split(/([«»])/u)) if (part === '«') ranges.push([text.length]); else if (part === '»') ranges.at(-1).push(text.length); else text += part;
  return applyEdits(text, await layout().layout(text, { style, level, ranges }));
}

/**
 * cases: [{ name, code, to, style?, isUnstable? }]. to: the text that IntelliJ IDEA makes of the code with these settings; a line break before it doesn't count. Whatever is laid out stays as it is
 * the second time, unless the original itself goes on changing it (isUnstable) or only a part was asked for.
 */
function layoutCases(title, cases) {
  test(title, { skip, timeout: 180_000 }, async t => {
    for (const { name, code, to, style, isUnstable } of cases) await t.test(name, async () => {
      const wanted = to.replace(/^\n/u, ''), found = await laidOut(code, style); assert.equal(found, wanted); if (!isUnstable && !code.includes('«')) assert.equal(await laidOut(found, style), wanted, 'the second time');
    });
  });
}

module.exports = { engine, laidOut, layout, layoutCases, skip };
