'use strict';

// Reads where the statements and the expressions of a Java file begin and end. It does not know what the names mean.
// A part that cannot be read, as in code that is still being typed, is skipped and the rest is read all the same.

const TOKEN = /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"""(?:\\[\s\S]|[^\\])*?(?:"""|$)|"(?:\\.|[^"\\\r\n])*"?|'(?:\\.|[^'\\\r\n])*'?|[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*|\.?\d(?:[eEpP][+-]|[\w.])*|->|::|\.\.\.|\+\+|--|&&|\|\||<<=?|[+\-*/%&|^=!<>]=|[\s\S]/yu;
const WORD = /^[\p{L}\p{Nl}_$]/u;
const MODIFIERS = new Set(['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'transient', 'volatile', 'strictfp', 'default', 'sealed']);
const PRIMITIVES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double', 'void']);
const NOT_NAMES = new Set(['instanceof', 'new', 'return', 'throw', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'try', 'catch', 'finally', 'break', 'continue', 'assert', 'class', 'interface', 'enum', 'extends', 'implements', 'throws', 'import', 'package', 'true', 'false', 'null', 'this', 'super', 'synchronized']);
const STRENGTH = { __proto__: null, '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, instanceof: 7, '<<': 8, '>>': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
const ASSIGNS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=']);
const CLOSING = { __proto__: null, '(': ')', '[': ']', '{': '}' };

class Unreadable extends Error {}

class Reader {
  constructor(text) {
    this.text = text; this.tokens = []; this.nodes = []; this.at = 0;
    TOKEN.lastIndex = 0;
    for (let start = 0; start < text.length; start = TOKEN.lastIndex) {
      const value = TOKEN.exec(text)[0];
      if (!/^(?:\s|\/\/|\/\*)/u.test(value)) this.tokens.push({ value, start, end: start + value.length });
    }
  }
  get value() { return this.tokens[this.at]?.value; }
  peek(step = 1) { return this.tokens[this.at + step]?.value; }
  get start() { return this.tokens[this.at]?.start ?? this.text.length; }
  get end() { return this.tokens[this.at - 1]?.end ?? 0; }
  isWord(step = 0) { const value = this.peek(step); return value !== undefined && WORD.test(value) && !NOT_NAMES.has(value); }
  take(value) {
    if (this.value !== value) throw new Unreadable(`${value} is missing at ${this.start}`);
    return this.tokens[this.at++];
  }
  has(value) { if (this.value !== value) return false; this.at++; return true; }
  node(type, start, more) {
    const node = { type, start, end: this.end, ...more };
    this.nodes.push(node);
    return node;
  }
  /** The token after the bracket that closes the one at a token. */
  after(at) {
    const open = [];
    for (let index = at; index < this.tokens.length; index++) {
      const { value } = this.tokens[index];
      if (CLOSING[value]) open.push(CLOSING[value]);
      else if (value === ')' || value === ']' || value === '}') {
        if (open.pop() !== value) throw new Unreadable('The brackets do not match');
        if (!open.length) return index + 1;
      }
    }
    throw new Unreadable('A bracket is not closed');
  }

  file() {
    while (this.at < this.tokens.length) {
      if (this.atType()) this.carefully(() => this.typeDeclaration());
      else this.at++;
    }
    link(this.nodes);
    return this.nodes;
  }
  range(at) { const { start, end } = this.tokens[at]; return [start, end]; }
  /** Reads a part, or goes on behind it when it cannot be read. */
  carefully(read) {
    const at = this.at, nodes = this.nodes.length;
    try { return read(); } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      this.nodes.length = nodes;
      this.at = at;
      this.skip();
      return undefined;
    }
  }
  skip() {
    for (const from = this.at; this.at < this.tokens.length;) {
      const { value } = this;
      if (value === '}') { if (this.at === from) this.at++; return; }
      if (CLOSING[value]) {
        try { this.at = this.after(this.at); } catch { this.at++; return; }
        if (value === '{') return;
      } else { this.at++; if (value === ';') return; }
    }
  }

  // Types and their members.
  atType() {
    if (this.peek(-1) === '.') return false;
    return ['class', 'interface', 'enum'].includes(this.value) || this.value === '@' && this.peek() === 'interface' ||
      this.value === 'record' && this.isWord(1) && ['(', '<'].includes(this.peek(2));
  }
  typeDeclaration() {
    const start = this.start, isEnum = this.value === 'enum', word = this.value === '@' ? '@interface' : this.value;
    this.at += word === '@interface' ? 2 : 1;
    if (!this.isWord()) throw new Unreadable('A type has no name');
    const name = this.range(this.at);
    while (this.value !== '{') {
      if (this.at >= this.tokens.length || this.value === ';' || this.value === '}') throw new Unreadable('A type has no body');
      if (this.value === '(') this.at = this.after(this.at); else this.at++;
    }
    const body = this.classBody(isEnum);
    return this.node('type', start, { word, name, body });
  }
  annotations() {
    while (this.value === '@' && this.peek() !== 'interface') {
      this.at += 2;
      while (this.value === '.') this.at += 2;
      if (this.value === '(') this.at = this.after(this.at);
    }
  }
  modifiers() {
    for (;;) {
      this.annotations();
      if (this.value === 'non' && this.peek() === '-') this.at += 3;
      else if (this.value === 'sealed' && !WORD.test(this.peek() ?? '')) return;
      else if (MODIFIERS.has(this.value) && !(this.value === 'default' && [':', '->'].includes(this.peek()))) this.at++;
      else return;
    }
  }
  classBody(isEnum = false) {
    const { start } = this.take('{'), members = [];
    if (isEnum) this.constants();
    // A type or a block that is not closed yet goes to the end of the file.
    while (this.value !== '}' && this.at < this.tokens.length) {
      const from = this.at, member = this.carefully(() => this.member());
      if (member) members.push(member);
      if (this.at === from) this.at++;
    }
    this.has('}');
    return this.node('class-body', start, { members });
  }
  constants() {
    while (this.value !== ';' && this.value !== '}') {
      this.annotations();
      if (!this.isWord()) throw new Unreadable('A constant has no name');
      const { start } = this, name = this.range(this.at++);
      if (this.value === '(') this.arguments();
      if (this.value === '{') this.classBody();
      this.node('constant', start, { name });
      if (!this.has(',') && this.value !== ';' && this.value !== '}') throw new Unreadable('A constant is not closed');
    }
    this.has(';');
  }
  member() {
    if (this.has(';')) return undefined;
    const { start, at: from } = this;
    this.modifiers();
    const modifiers = this.tokens.slice(from, this.at).map(token => token.value), names = [];
    if (this.value === '{') return this.node('initializer', start, { body: this.block() });
    if (this.atType()) return this.typeDeclaration();
    /** The name before the sign at this place. Array brackets may stand between them. */
    const nameBefore = () => {
      let at = this.at - 1;
      while (this.tokens[at].value === ']' && this.tokens[at - 1].value === '[') at -= 2;
      return WORD.test(this.tokens[at].value) ? at : undefined;
    };
    let first, method;
    for (let generic = 0; ; this.at++) {
      const { value } = this;
      if (value === undefined || value === '}') throw new Unreadable('A member is not closed');
      if (value === '(') {
        const at = nameBefore();
        if (method || generic > 0 || at === undefined || this.tokens[at - 1]?.value === '@') this.at = this.after(this.at) - 1;
        else { method = { modifiers, name: this.range(at), isConstructor: at === first, parameters: this.parameters() }; this.at--; }
        continue;
      }
      if (value === '<') generic++; else if (value === '>') generic--; else if (generic <= 0) first ??= this.at;
      if (!method && generic <= 0 && [',', ';', '='].includes(value)) { const at = nameBefore(); if (at !== undefined) names.push(this.range(at)); }
      if (value === ';') { this.at++; return this.node(method ? 'method' : 'field', start, method ?? { modifiers, names }); }
      if (value === '{') {
        // A record's constructor may leave its parameters out.
        const at = method ? undefined : nameBefore();
        method ??= { modifiers, name: at === undefined ? undefined : this.range(at), isConstructor: true, parameters: [] };
        return this.node('method', start, { ...method, body: this.block() });
      }
      // The value of an annotation's element.
      if (value === 'default') {
        while (this.value !== ';') {
          if (this.at >= this.tokens.length || this.value === '}') throw new Unreadable('A member is not closed');
          this.at = CLOSING[this.value] ? this.after(this.at) : this.at + 1;
        }
        this.at++;
        return this.node('method', start, method);
      }
      if (value === '=' && generic <= 0) {
        const values = this.declarators(names);
        this.take(';');
        return this.node('field', start, { modifiers, names, values });
      }
    }
  }
  parameters() {
    const list = [], close = this.after(this.at) - 1;
    this.take('(');
    while (this.at < close) {
      this.modifiers();
      const { start, at } = this;
      for (let generic = 0; this.at < close && (generic > 0 || this.value !== ','); this.at++) {
        if (this.value === '<') generic++; else if (this.value === '>') generic--;
      }
      let last = this.at - 1;
      while (last > at && this.tokens[last].value === ']') last -= 2;
      if (last > at && WORD.test(this.tokens[last].value) && this.tokens[last].value !== 'this') {
        list.push({ type: this.text.slice(start, this.tokens[last - 1].end).replace(/\s+/gu, ' ') + '[]'.repeat((this.at - 1 - last) / 2), name: this.range(last) });
      }
      this.at++;
    }
    this.at = close + 1;
    return list;
  }
  /** From the = of the first name on. */
  declarators(names = []) {
    const values = [];
    for (;;) {
      if (this.has('=')) values.push(this.value === '{' ? this.arrayValues() : this.expression());
      if (!this.has(',')) return values;
      if (!this.isWord()) throw new Unreadable('A variable has no name');
      names.push(this.range(this.at++));
      while (this.has('[')) this.take(']');
    }
  }

  // Statements.
  block() {
    const { start } = this.take('{'), statements = this.statements(() => this.value === '}');
    this.has('}');
    return this.node('block', start, { statements });
  }
  statements(done) {
    const list = [];
    while (!done() && this.at < this.tokens.length) {
      const from = this.at, statement = this.carefully(() => this.statement());
      if (statement) list.push(statement);
      if (this.at === from) this.at++;
    }
    return list;
  }
  condition() { this.take('('); const value = this.expression(); this.take(')'); return value; }
  statement() {
    const { start, value } = this;
    if (value === '{') return this.block();
    if (this.has(';')) return this.node('empty', start);
    if (value === 'if') {
      this.at++;
      this.condition();
      const then = this.statement(), elseStart = this.start;
      const otherwise = this.has('else') ? this.statement() : undefined;
      return this.node('if', start, { then, otherwise, ...(otherwise && { elseStart }) });
    }
    if (value === 'for') return this.loop(start);
    if (value === 'while') { this.at++; this.condition(); const body = this.statement(); return this.node('while', start, { body }); }
    if (value === 'do') {
      this.at++;
      const body = this.statement();
      this.take('while'); this.condition(); this.take(';');
      return this.node('do', start, { body });
    }
    if (value === 'try') return this.attempt(start);
    if (value === 'synchronized' && this.peek() === '(') { this.at++; this.condition(); const body = this.block(); return this.node('synchronized', start, { body }); }
    if (value === 'switch') {
      const more = this.choice();
      if (this.value !== '.') return this.node('switch', start, more);
      throw new Unreadable('A value of a switch is used as a statement');
    }
    if (value === 'return' || value === 'throw' || value === 'yield' && !['=', '.', '[', '++', '--', '+=', '-='].includes(this.peek())) {
      this.at++;
      const result = this.value === ';' ? undefined : this.expression();
      this.take(';');
      return this.node(value, start, { value: result });
    }
    if (value === 'break' || value === 'continue') { this.at++; if (this.isWord()) this.at++; this.take(';'); return this.node('jump', start, { word: value }); }
    if (value === 'assert') { this.at++; this.expression(); if (this.has(':')) this.expression(); this.take(';'); return this.node('assert', start); }
    if (this.isWord() && this.peek() === ':') { this.at += 2; const body = this.statement(); return this.node('labeled', start, { body }); }
    this.modifiers();
    if (this.atType()) { this.typeDeclaration(); return this.node('local-class', start); }
    const declared = this.declaration();
    if (declared) { this.take(';'); return this.node('declaration', start, declared); }
    const expression = this.expression();
    this.take(';');
    return this.node('expression', start, { value: expression });
  }
  /** A type and a name, and their values. Nothing when it is something else. */
  declaration() {
    const at = this.at;
    if (this.type() && this.isWord() && ['=', ';', ',', '['].includes(this.peek())) {
      this.at++;
      while (this.has('[')) this.take(']');
      return { values: this.declarators() };
    }
    this.at = at;
    return undefined;
  }
  loop(start) {
    this.take('for');
    const close = this.after(this.at) - 1;
    this.take('(');
    let init;
    const each = !this.tokens.slice(this.at, close).some((token, index, all) => token.value === ';' && depth(all, index) === 0);
    if (each) {
      this.modifiers();
      if (!this.type() || !this.isWord()) {
        while (this.value !== ':' && this.at < close) this.at++;
      } else this.at++;
      this.take(':');
      this.expression();
    } else {
      const from = this.start;
      if (this.value !== ';') {
        this.modifiers();
        if (!this.declaration()) do this.expression(); while (this.has(','));
        init = [from, this.end];
      }
      this.take(';');
      if (this.value !== ';') this.expression();
      this.take(';');
      if (this.value !== ')') do this.expression(); while (this.has(','));
    }
    this.take(')');
    const body = this.statement();
    return this.node('for', start, { init, body });
  }
  attempt(start) {
    this.take('try');
    const resources = [], catches = [];
    if (this.has('(')) {
      while (this.value !== ')') {
        const from = this.start;
        this.modifiers();
        if (!this.declaration()) this.expression();
        resources.push([from, this.end]);
        if (!this.has(';')) break;
      }
      this.take(')');
    }
    const body = this.block();
    while (this.value === 'catch') {
      const from = this.start;
      this.at++;
      this.at = this.after(this.at);
      const caught = this.block();
      catches.push(this.node('catch', from, { body: caught }));
    }
    const last = this.start, always = this.has('finally') ? this.block() : undefined;
    if (always) this.node('finally', last, { body: always });
    return this.node('try', start, { resources, body, catches, always });
  }
  choice() {
    this.take('switch');
    this.condition();
    this.take('{');
    const cases = [], label = () => this.value === 'case' || this.value === 'default' && [':', '->'].includes(this.peek());
    while (this.value !== '}') {
      if (!label()) throw new Unreadable('A case is missing');
      const from = this.start;
      while (this.value !== ':' && this.value !== '->') {
        if (this.at >= this.tokens.length || this.value === ';' || this.value === '}') throw new Unreadable('A case is not closed');
        if (CLOSING[this.value]) this.at = this.after(this.at); else this.at++;
      }
      if (this.has('->')) {
        const bodyStart = this.start, isStatement = this.value === '{' || this.value === 'throw', body = isStatement ? this.statement() : this.expression();
        if (!isStatement) this.take(';');
        cases.push(this.node('case', from, { arrow: true, isStatement, body, bodyStart }));
      } else {
        const bodyStart = this.take(':').end, statements = this.statements(() => this.value === '}' || label());
        cases.push(this.node('case', from, { arrow: false, statements, bodyStart }));
      }
    }
    this.take('}');
    return { cases };
  }

  // Types as they stand before a name. They answer whether there was one.
  type() {
    this.annotations();
    if (PRIMITIVES.has(this.value)) this.at++;
    else {
      do {
        this.annotations();
        if (!this.isWord()) return false;
        this.at++;
        if (this.value === '<' && !this.typeArguments()) return false;
      } while (this.value === '.' && (WORD.test(this.peek() ?? '') || this.peek() === '@') && this.has('.'));
    }
    while (this.value === '[' && this.peek() === ']') this.at += 2;
    return true;
  }
  typeArguments() {
    this.take('<');
    if (this.has('>')) return true;
    do {
      this.annotations();
      if (this.has('?')) { if (this.value === 'extends' || this.value === 'super') { this.at++; if (!this.type()) return false; } } else if (!this.type()) return false;
      while (this.has('&')) if (!this.type()) return false;
    } while (this.has(','));
    return this.has('>');
  }
  /** Goes over a type when one stands here and something follows it. */
  typeBefore(follows) {
    const at = this.at;
    if (this.type() && follows()) return true;
    this.at = at;
    return false;
  }

  // Expressions.
  atLambda() {
    if (this.isWord() && this.peek() === '->') return true;
    if (this.value !== '(') return false;
    try { return this.tokens[this.after(this.at)]?.value === '->'; } catch { return false; }
  }
  lambda() {
    const { start } = this;
    if (this.value === '(') this.at = this.after(this.at); else this.at++;
    this.take('->');
    const body = this.value === '{' ? this.block() : this.expression();
    return this.node('lambda', start, { body });
  }
  expression() {
    if (this.atLambda()) return this.lambda();
    const { start } = this, left = this.ternary(), operator = this.operator();
    if (!operator || !ASSIGNS.has(operator.value)) return left;
    this.at += operator.size;
    const value = this.expression();
    return this.node('assignment', start, { value });
  }
  ternary() {
    const { start } = this, condition = this.binary(1);
    if (!this.has('?')) return condition;
    const then = this.expression();
    this.take(':');
    const otherwise = this.atLambda() ? this.lambda() : this.ternary();
    return this.node('ternary', start, { condition, then, otherwise });
  }
  /** The operator at this place. Shifts to the right are read as single signs, because types end in them too. */
  operator() {
    const { value } = this;
    if (value !== '>') return value === undefined ? undefined : { value, size: 1 };
    let text = '>', size = 1;
    while (['>', '>='].includes(this.peek(size)) && this.tokens[this.at + size].start === this.tokens[this.at + size - 1].end && !text.endsWith('=')) text += this.peek(size++);
    return { value: text, size };
  }
  binary(least) {
    const { start } = this;
    let left = this.unary(), own;
    for (;;) {
      const operator = this.operator(), strength = operator && STRENGTH[operator.value];
      if (!strength || strength < least) return left;
      this.at += operator.size;
      if (operator.value === 'instanceof') {
        this.modifiers();
        if (!this.type()) throw new Unreadable('A type is missing');
        if (this.value === '(') this.at = this.after(this.at);
        if (this.isWord()) this.at++;
        left = this.node('instanceof', start);
        own = undefined;
        continue;
      }
      const right = this.binary(strength + 1);
      if (own === operator.value) { left.operands.push(right); left.end = this.end; this.nodes.splice(this.nodes.indexOf(left), 1); this.nodes.push(left); } else left = this.node('chain', start, { operands: [left, right] });
      own = operator.value;
    }
  }
  unary() {
    const { start, value } = this;
    if (['+', '-', '++', '--', '!', '~'].includes(value)) { this.at++; this.unary(); return this.node('unary', start); }
    if (value === '(' && this.cast()) { if (this.atLambda()) this.lambda(); else this.unary(); return this.node('cast', start); }
    return this.postfix();
  }
  cast() {
    const at = this.at, primitive = PRIMITIVES.has(this.peek());
    this.at++;
    let read = this.type();
    while (read && this.has('&')) read = this.type();
    if (read && this.has(')')) {
      const { value } = this;
      if (value !== undefined && value !== 'instanceof' && (WORD.test(value) || /^[\d"'.]/u.test(value) && value !== '.' && value !== '...' || ['(', '!', '~'].includes(value) || primitive && ['+', '-', '++', '--'].includes(value))) return true;
    }
    this.at = at;
    return false;
  }
  arguments() {
    const list = [];
    this.take('(');
    if (this.value !== ')') do list.push(this.expression()); while (this.has(','));
    this.take(')');
    return list;
  }
  arrayValues() {
    const { start } = this.take('{');
    while (this.value !== '}') {
      if (this.value === '{') this.arrayValues(); else this.expression();
      if (!this.has(',')) break;
    }
    this.take('}');
    return this.node('array', start);
  }
  creation() {
    const { start } = this.take('new'), from = this.start;
    this.annotations();
    if (this.value === '<') this.typeArguments();
    if (PRIMITIVES.has(this.value)) this.at++;
    else {
      do {
        this.annotations();
        if (!this.isWord()) throw new Unreadable('A type is missing');
        this.at++;
        if (this.value === '<' && !this.typeArguments()) throw new Unreadable('A type is not closed');
      } while (this.has('.'));
    }
    const name = [from, this.end];
    if (this.value === '(') {
      const args = this.arguments(), body = this.value === '{' ? this.classBody() : undefined;
      return this.node('creation', start, { name, args, body });
    }
    if (this.value !== '[') throw new Unreadable('Arguments are missing');
    while (this.has('[')) { if (this.value !== ']') this.expression(); this.take(']'); }
    if (this.value === '{') this.arrayValues();
    return this.node('new-array', start);
  }
  postfix() {
    const { start } = this;
    let node = this.primary();
    for (;;) {
      const { value } = this;
      if (value === '.') {
        this.at++;
        if (this.value === '<') this.typeArguments();
        if (this.value === 'new') { this.creation(); node = this.node('value', start); continue; }
        if (this.value === undefined || !WORD.test(this.value)) throw new Unreadable('A name is missing');
        this.at++;
        node = this.value === '(' ? this.call(start) : this.node('value', start);
      } else if (value === '[') {
        this.at++;
        if (this.value !== ']') this.expression();
        this.take(']');
        node = this.node('value', start);
      } else if (value === '::') {
        this.at++;
        if (this.value === '<') this.typeArguments();
        if (!this.has('new')) { if (!this.isWord()) throw new Unreadable('A name is missing'); this.at++; }
        node = this.node('value', start);
      } else if (value === '++' || value === '--') { this.at++; node = this.node('unary', start); } else return node;
    }
  }
  call(start) {
    const name = [start, this.end], args = this.arguments();
    return this.node('call', start, { name, args });
  }
  primary() {
    const { start, value } = this;
    if (value === undefined) throw new Unreadable('A value is missing');
    if (value === '(') {
      this.at++;
      this.expression();
      this.take(')');
      return this.node('value', start);
    }
    if (value === 'new') return this.creation();
    if (value === 'switch') return this.node('switch', start, { ...this.choice(), isExpression: true });
    if (/^[\d"'.]/u.test(value) && value !== '.' && value !== '...') { this.at++; return this.node('value', start); }
    if (PRIMITIVES.has(value)) { this.type(); return this.node('value', start); }
    if (!WORD.test(value) || NOT_NAMES.has(value) && !['true', 'false', 'null', 'this', 'super'].includes(value)) throw new Unreadable('A value is missing');
    if (!NOT_NAMES.has(value) && (this.peek() === '<' || this.peek() === '[') && this.typeBefore(() => this.value === '::' || this.value === '.' && this.peek() === 'class' && this.peek(-1) === ']')) return this.node('value', start);
    this.at++;
    return this.value === '(' ? this.call(start) : this.node('value', start);
  }
}

function depth(tokens, at) {
  let open = 0;
  for (let index = 0; index < at; index++) {
    if (CLOSING[tokens[index].value]) open++;
    else if ([')', ']', '}'].includes(tokens[index].value)) open--;
  }
  return open;
}

/** Gives every part the part it stands in. Of two with the same place the one read last is around the other. */
function link(nodes) {
  const order = nodes.map((node, index) => ({ node, index })).sort((a, b) => a.node.start - b.node.start || b.node.end - a.node.end || b.index - a.index), open = [];
  for (const { node } of order) {
    while (open.length && open.at(-1).end < node.end) open.pop();
    while (open.length && open.at(-1).end <= node.start) open.pop();
    node.parent = open.at(-1);
    open.push(node);
  }
}

/** The parts of a Java file, each with its place, its kind and the part around it. */
const javaParts = text => new Reader(String(text)).file();
/** The same, and the words and signs of the file. */
function javaFile(text) {
  const reader = new Reader(String(text));
  return { parts: reader.file(), tokens: reader.tokens };
}
/** The parts around a place, the closest first. */
function partsAround(nodes, offset) {
  let inner;
  for (const node of nodes) if (node.start <= offset && offset < node.end && (!inner || node.end - node.start < inner.end - inner.start || node.end - node.start === inner.end - inner.start && inner.parent === node.parent)) inner = node;
  // Parts with the same place: start with the innermost of them.
  for (let found = true; inner && found;) { found = false; for (const node of nodes) if (node.parent === inner && node.start === inner.start && node.end === inner.end) { inner = node; found = true; break; } }
  const list = [];
  for (let node = inner; node; node = node.parent) list.push(node);
  return list;
}

module.exports = { javaFile, javaParts, partsAround };
