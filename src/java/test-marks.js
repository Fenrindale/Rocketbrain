'use strict';

const {lexJava} = require('../spring/java');

const MAX_SOURCE = 1024 * 1024;
const TEST_ANNOTATION = new Set(['Test','ParameterizedTest','RepeatedTest','TestFactory','TestTemplate']);
const WORD = /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u;

// The test classes and test methods that a source names: `at` is the place of the name, `from` and `to` are the first and the last
// place of the declaration, `binary` is the class as the engine names it without its package. Undefined while the text can't be read.
function sourceTestMarks(source) {
  if (typeof source !== 'string' || source.length > MAX_SOURCE) return undefined;
  const {tokens,issues} = lexJava(source);
  if (issues.length) return undefined;
  const text = index=>tokens[index]?.text, marks = [], scopes = [];
  const imported = tokens.some((token,index)=>token.text === 'import' && text(index+1) === 'org' && ['junit','testng'].includes(text(index+3)));
  // The closing one of the bracket at `index`.
  const closing = (index,open,close)=>{ let depth = 0, at = index; for (;at < tokens.length;at++) if (text(at) === open) depth++; else if (text(at) === close && !--depth) break; return at; };
  let declared, test = false, begin;
  const fresh = ()=>{ declared = undefined; test = false; begin = undefined; };
  for (let index=0;index<tokens.length;index++) {
    const word = text(index), scope = scopes.at(-1);
    if (word === '@' && text(index+1) !== 'interface') {
      let end = index+1;
      while (text(end+1) === '.') end += 2;
      const whole = end > index+1;
      if (TEST_ANNOTATION.has(text(end)) && (whole ? text(index+1) === 'org' && ['junit','testng'].includes(text(index+3)) : imported)) test = true;
      begin ??= tokens[index].start;
      index = text(end+1) === '(' ? closing(end+1,'(',')') : end;
    } else if ((['class','interface','enum'].includes(word) || word === 'record' && ['(','<'].includes(text(index+2))) && text(index-1) !== '.' && WORD.test(text(index+1) ?? '')) {
      declared = {name:text(index+1),at:tokens[index+1].start,from:begin ?? tokens[index].start}; index++;
      if (text(index+1) === '(') index = closing(index+1,'(',')');
    } else if (word === '{') { scopes.push({...declared,tests:0}); fresh(); }
    else if (word === '}') {
      const ended = scopes.pop(), around = scopes.at(-1); fresh();
      if (!ended?.name || !ended.tests) continue;
      marks.push({kind:'class',name:ended.name,at:ended.at,from:ended.from,to:tokens[index].start,binary:[...scopes,ended].map(item=>item.name).filter(Boolean).join('$')});
      if (around) around.tests += ended.tests;
    } else if (word === ';') fresh();
    else if (test && scope?.name && text(index+1) === '(' && WORD.test(word)) {
      let end = closing(index+1,'(',')');
      while (end < tokens.length && text(end) !== '{' && text(end) !== ';') end++;
      if (text(end) === '{') end = closing(end,'{','}');
      marks.push({kind:'method',name:word,at:tokens[index].start,from:begin ?? tokens[index].start,to:tokens[Math.min(end,tokens.length-1)].start,binary:scopes.map(item=>item.name).filter(Boolean).join('$')});
      scope.tests++; index = end; fresh();
    }
  }
  return marks.sort((a,b)=>a.at-b.at);
}

// Where the class of a main method has its name, for the second arrow of that class.
function classPlace(source,name,before) {
  const {tokens} = lexJava(source);
  return tokens.findLast((token,index)=>token.start < before && token.text === name && ['class','interface','enum','record'].includes(tokens[index-1]?.text))?.start;
}

module.exports = {sourceTestMarks,classPlace};
