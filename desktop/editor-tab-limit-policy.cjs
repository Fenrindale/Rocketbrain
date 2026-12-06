'use strict';

const crypto = require('node:crypto');

const sourcePath = 'src/vs/workbench/browser/parts/editor/editorsObserver.ts';
const sourceSha256 = '25f20c67f2d6563d62e2214a27be0dc03ca3f310f788a671eb2a4debcec08b65';
const policyKey = 'rocketbrain.workbench.editorTabLimitPolicy';

function replaceUnique(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('Pinned editor tab limit policy anchor is missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchSource(source) {
  let result = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(result).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  result = replaceUnique(result,
    '\tprivate readonly keyMap = new Map<GroupIdentifier, Map<EditorInput, IEditorIdentifier>>();',
    '\tprivate readonly keyMap = new Map<GroupIdentifier, Map<EditorInput, IEditorIdentifier>>();\n' +
    '\tprivate readonly rocketbrainOpenedOrder = new WeakMap<IEditorIdentifier, number>();\n' +
    '\tprivate rocketbrainOpenedSequence = 0;');
  result = replaceUnique(result,
    '\tindex: number;\n}',
    '\tindex: number;\n\topenedOrder?: number;\n}');
  result = replaceUnique(result,
    '\t\treturn key;\n\t}\n\n\tprivate async ensureOpenedEditorsLimit',
    '\t\tif (!this.rocketbrainOpenedOrder.has(key)) {\n' +
    '\t\t\tthis.rocketbrainOpenedOrder.set(key, ++this.rocketbrainOpenedSequence);\n' +
    '\t\t}\n\t\treturn key;\n\t}\n\n\tprivate async ensureOpenedEditorsLimit');
  result = replaceUnique(result,
    '\t\tconst leastRecentlyClosableEditors = mostRecentEditorsCountingForLimit.reverse().filter(({ editor, groupId }) => {',
    `\t\tconst policy = (this.editorGroupService.mainPart as unknown as { configurationService?: { getValue<T>(key: string): T } })\n` +
    `\t\t\t.configurationService?.getValue<string>('${policyKey}');\n` +
    '\t\tconst closeOrder = policy === \'close-unchanged\'\n' +
    '\t\t\t? [...mostRecentEditorsCountingForLimit].sort((a, b) =>\n' +
    '\t\t\t\t(this.rocketbrainOpenedOrder.get(this.keyMap.get(a.groupId)?.get(a.editor)!) ?? Number.MAX_SAFE_INTEGER) -\n' +
    '\t\t\t\t(this.rocketbrainOpenedOrder.get(this.keyMap.get(b.groupId)?.get(b.editor)!) ?? Number.MAX_SAFE_INTEGER))\n' +
    '\t\t\t: mostRecentEditorsCountingForLimit.reverse();\n' +
    '\t\tconst leastRecentlyClosableEditors = closeOrder.filter(({ editor, groupId }) => {');
  result = replaceUnique(result,
    '\t\tconst leastRecentlyClosableEditors = closeOrder.filter(({ editor, groupId }) => {\n\t\t\tif ((editor.isDirty() && !editor.isSaving()) || editor.hasCapability(EditorInputCapabilities.Scratchpad)) {\n\t\t\t\treturn false; // not dirty editors (unless in the process of saving) or scratchpads',
    '\t\tconst leastRecentlyClosableEditors = closeOrder.filter(({ editor, groupId }) => {\n\t\t\tif (editor.isDirty() || editor.hasCapability(EditorInputCapabilities.Scratchpad)) {\n\t\t\t\treturn false; // never close dirty editors or scratchpads');
  result = replaceUnique(result,
    'if (this.editorGroupsContainer.getGroup(groupId)?.isSticky(editor)) {\n\t\t\t\treturn false; // never sticky editors',
    'if (this.editorGroupsContainer.getGroup(groupId)?.isSticky(editor) || this.editorGroupsContainer.getGroup(groupId)?.isPinned(editor)) {\n\t\t\t\treturn false; // never sticky or pinned editors');
  result = replaceUnique(result,
    '\t\t\t\treturn { groupId, index };',
    '\t\t\t\treturn { groupId, index, openedOrder: this.rocketbrainOpenedOrder.get(this.keyMap.get(groupId)?.get(editor)!) };');
  result = replaceUnique(result,
    '\t\tfor (const { groupId, index } of serialized.entries) {',
    '\t\tfor (const { groupId, index, openedOrder } of serialized.entries) {');
  result = replaceUnique(result,
    '\t\t\tconst editorIdentifier = this.ensureKey(group, editor);\n\t\t\tmapValues.push([editorIdentifier, editorIdentifier]);',
    '\t\t\tconst editorIdentifier = this.ensureKey(group, editor);\n' +
    '\t\t\tif (Number.isSafeInteger(openedOrder) && openedOrder! > 0) {\n' +
    '\t\t\t\tthis.rocketbrainOpenedOrder.set(editorIdentifier, openedOrder!);\n' +
    '\t\t\t\tthis.rocketbrainOpenedSequence = Math.max(this.rocketbrainOpenedSequence, openedOrder!);\n' +
    '\t\t\t}\n\t\t\tmapValues.push([editorIdentifier, editorIdentifier]);');
  result = replaceUnique(result,
    '\t\tthis.mostRecentEditorsMap.fromJSON(mapValues);\n\t}',
    '\t\tthis.mostRecentEditorsMap.fromJSON(mapValues);\n' +
    '\t\tlet highestOpenedOrder = 0;\n' +
    '\t\tfor (const [identifier] of mapValues) {\n' +
    '\t\t\thighestOpenedOrder = Math.max(highestOpenedOrder, this.rocketbrainOpenedOrder.get(identifier) ?? 0);\n' +
    '\t\t}\n' +
    '\t\tthis.rocketbrainOpenedSequence = highestOpenedOrder;\n\t}');
  return result;
}

function patchCompiled(source) {
  let result = source;
  result = replaceUnique(result,
    'let r=n.reverse().filter(({editor:l,groupId:u})',
    'let r=this.rocketbrainLimitOrder(n).filter(({editor:l,groupId:u})');
  result = replaceUnique(result,
    'r=this.rocketbrainLimitOrder(n).filter(({editor:l,groupId:u})=>!(l.isDirty()&&!l.isSaving()',
    'r=this.rocketbrainLimitOrder(n).filter(({editor:l,groupId:u})=>!(l.isDirty()');
  result = replaceUnique(result,
    'this.editorGroupsContainer.getGroup(u)?.isSticky(l)))',
    'this.editorGroupsContainer.getGroup(u)?.isSticky(l)||this.editorGroupsContainer.getGroup(u)?.isPinned(l)))');
  result = replaceUnique(result,
    'if(l!==-1)return{groupId:r,index:l}',
    'if(l!==-1)return{groupId:r,index:l,openedOrder:this.rocketbrainOpenedOrder?.get(this.keyMap.get(r)?.get(n))}');
  result = replaceUnique(result,
    'for(let{groupId:i,index:n}of e.entries)',
    'for(let{groupId:i,index:n,openedOrder:o}of e.entries)');
  result = replaceUnique(result,
    'let c=this.ensureKey(r,a);t.push([c,c])',
    'let c=this.ensureKey(r,a);Number.isSafeInteger(o)&&o>0&&(this.rocketbrainOpenedOrder.set(c,o),this.rocketbrainOpenedSequence=Math.max(this.rocketbrainOpenedSequence,o));t.push([c,c])');
  result = replaceUnique(result,
    'this.mostRecentEditorsMap.fromJSON(t)}',
    'this.mostRecentEditorsMap.fromJSON(t);let highest=0;for(const[key]of t)highest=Math.max(highest,this.rocketbrainOpenedOrder.get(key)??0);this.rocketbrainOpenedSequence=highest}');
  const anchor = 'm9=I([m(1,Dt),m(2,fe)],m9);';
  const hook = `(()=>{\n` +
    `  const nativeEnsure=m9.prototype.ensureKey;\n` +
    `  m9.prototype.ensureKey=function(group,editor){const key=nativeEnsure.call(this,group,editor);this.rocketbrainOpenedOrder??=new WeakMap;this.rocketbrainOpenedSequence??=0;if(!this.rocketbrainOpenedOrder.has(key))this.rocketbrainOpenedOrder.set(key,++this.rocketbrainOpenedSequence);return key};\n` +
    `  m9.prototype.rocketbrainLimitOrder=function(editors){const policy=this.editorGroupService.mainPart?.configurationService?.getValue?.("${policyKey}");if(policy!=="close-unchanged")return editors.reverse();return editors.slice().sort((a,b)=>(this.rocketbrainOpenedOrder?.get(this.keyMap.get(a.groupId)?.get(a.editor))??Number.MAX_SAFE_INTEGER)-(this.rocketbrainOpenedOrder?.get(this.keyMap.get(b.groupId)?.get(b.editor))??Number.MAX_SAFE_INTEGER))};\n` +
    `})();`;
  return replaceUnique(result, anchor, anchor + hook);
}

module.exports = { sourcePath, sourceSha256, policyKey, patchSource, patchCompiled };
