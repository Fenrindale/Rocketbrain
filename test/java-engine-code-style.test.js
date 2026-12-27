'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { byField } = require('../src/java/code-style');
const { engineCodeStyle } = require('../src/java/engine-code-style');
const { engine, skip } = require('./helpers/java-layout-cases');

// What the page Code Style > Java says, as the formatter of the Java engine understands it.

test('every value of every field gives the engine something that it knows how to read', () => {
  const said = /^(?:true|false|\d+|insert|do not insert|space|tab|end_of_line|next_line(?:_shifted|_on_wrap)?|one_line_(?:never|preserve)|common_lines|separate_lines_if_wrapped)$/u;
  for (const [field, { choices, usual }] of byField) for (const value of choices ? Object.keys(choices).map(Number) : typeof usual === 'boolean' ? [!usual] : typeof usual === 'number' ? [0, 7] : [])
    for (const [name, text] of Object.entries(engineCodeStyle({ [field]: value }))) assert.match(text, said, `${field} ${value}: ${name}`);
});

test('wraps, braces, indents', () => {
  const of = (style, ...names) => { const all = engineCodeStyle(style); return names.map(name => all[name]); }, call = 'alignment_for_arguments_in_method_invocation', head = 'alignment_for_parameters_in_method_declaration';
  // What never wraps keeps the breaks that somebody made: such a list may wrap, at a margin that no line comes to.
  assert.deepEqual(of({}, call, head, 'lineSplit', 'comment.line_length', 'join_wrapped_lines'), ['16', '18', '9999', '120', 'false']); assert.deepEqual(of({ KEEP_LINE_BREAKS: false }, call, 'join_wrapped_lines'), ['0', 'true']);
  assert.deepEqual(of({ CALL_PARAMETERS_WRAP: 5, METHOD_PARAMETERS_WRAP: 2, ALIGN_MULTILINE_PARAMETERS: false, RIGHT_MARGIN: 90 }, call, head, 'lineSplit'), ['48', '49', '90']);
  assert.deepEqual(of({ CLASS_BRACE_STYLE: 2, BRACE_STYLE: 5, LAMBDA_BRACE_STYLE: 3 }, 'brace_position_for_type_declaration', 'brace_position_for_block', 'brace_position_for_lambda_body', 'brace_position_for_method_declaration'), ['next_line', 'next_line_on_wrap', 'next_line_shifted', 'end_of_line']);
  assert.deepEqual(of({ INDENT_SIZE: 2, CONTINUATION_INDENT_SIZE: 6, USE_TAB_CHARACTER: true, TAB_SIZE: 8 }, 'tabulation.char', 'tabulation.size', 'indentation.size', 'continuation_indentation'), ['tab', '8', '2', '3']);
});

const plugins = engine && fs.readdirSync(engine.root).map(name => path.join(engine.root, name, 'plugins')).find(folder => fs.existsSync(folder)) || engine && path.join(engine.root, 'plugins');
test('the formatter of the engine takes all of it and lays out code by it', { skip: skip || !fs.existsSync(plugins ?? '') && 'no engine to ask', timeout: 120_000 }, t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-style-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, 'Lay.java'), `import java.util.*; import org.eclipse.jdt.core.formatter.*; import org.eclipse.jface.text.Document;
    public class Lay { public static void main(String[] a) throws Exception { for (String all : java.nio.file.Files.readAllLines(java.nio.file.Path.of(a[0]))) { var o = DefaultCodeFormatterConstants.getEclipseDefaultSettings(); for (String s : all.split(";")) { var two = s.split("="); String k = "org.eclipse.jdt.core.formatter." + two[0]; if (!o.containsKey(k)) throw new Error(k); o.put(k, two[1]); }
      for (String k : new String[] {"source", "compliance"}) o.put("org.eclipse.jdt.core.compiler." + k, "21"); var d = new Document(a[1].replace('|', '\\n')); org.eclipse.jdt.core.ToolFactory.createCodeFormatter(o).format(CodeFormatter.K_COMPILATION_UNIT, d.get(), 0, d.getLength(), 0, "\\n").apply(d); System.out.print(d.get().replace("\\n", "|") + "\\n"); } } }`);
  const code = 'class A{int a(int b){if(b>1){return b;}else{return a(b,|2);}}}', styles = [{}, { METHOD_BRACE_STYLE: 2, ELSE_ON_NEW_LINE: true, SPACE_BEFORE_IF_PARENTHESES: false, INDENT_SIZE: 2, CONTINUATION_INDENT_SIZE: 4 }, Object.fromEntries([...byField].map(([field, { choices, usual }]) => [field, choices ? Number(Object.keys(choices).at(-1)) : typeof usual === 'boolean' ? !usual : usual]))];
  fs.writeFileSync(path.join(folder, 'styles'), styles.map(style => Object.entries(engineCodeStyle(style)).map(pair => pair.join('=')).join(';')).join('\n'));
  const said = execFileSync(path.join(engine.javaHome, 'bin/java'), ['-cp', path.join(plugins, '*'), path.join(folder, 'Lay.java'), path.join(folder, 'styles'), code], { encoding: 'utf8' }).split('\n');
  assert.equal(said[0], 'class A {|    int a(int b) {|        if (b > 1) {|            return b;|        } else {|            return a(b,|                    2);|        }|    }|}'); assert.equal(said[1], 'class A {|  int a(int b)|  {|    if(b > 1) {|      return b;|    }|    else {|      return a(b,|          2);|    }|  }|}'); assert.ok(said[2].length > code.length);
});
