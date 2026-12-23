'use strict';

// The pinned Code OSS suggestion widget routes Enter and Tab through the same
// insertion mode. Only completion items marked by the JDT middleware use
// IntelliJ's Enter/Tab insert/replace split. Other providers retain their
// insertion behavior. Expanded candidates retain their guarded command path.
// The mark is read from $ident. The extension host adds it to a command, and
// the type of a command in the editor does not have it. The id of such a
// command is one of the extension host for all of them, and it takes nothing
// but its own argument. So Tab on an expanded candidate runs its command by
// name, with the qualified name that the row shows: no title comes along.
const sourcePath = 'src/vs/editor/contrib/suggest/browser/suggestController.ts';
const sourceSha256 = 'd2f84cdf99096869d13b0d73454061c132f9ba5a0fe46602826ffeca98a56720';
const tabCommand = 'rocketbrain.java.acceptSuggestionByTab';
const candidateCommand = 'rocketbrain.java.acceptExpandedCompletion';
const { jdtCommand } = require('../src/java/jdt-completion-acceptance');

function replaceOne(text, before, after) {
  const first = text.indexOf(before);
  if (first < 0 || text.indexOf(before, first + before.length) >= 0) {
    throw new Error('The pinned Java completion acceptance insertion point was not unique.');
  }
  return text.slice(0, first) + after + text.slice(first + before.length);
}

function patchJavaCompletionAcceptance(source, compiled = false) {
  if (compiled) {
    source = replaceOne(source,
      'a.push(this._commandService.executeCommand(r.completion.command.id,...r.completion.command.arguments?[...r.completion.command.arguments]:[]).catch',
      `a.push(this._commandService.executeCommand(...e&16&&r.completion.command.$ident?.startsWith("${candidateCommand} /")?["${candidateCommand}",r.completion.detail,"tab"]:[r.completion.command.id,...r.completion.command.arguments??[]]).catch`);
    source = replaceOne(source,
      'acceptSelectedSuggestion(o,e){let t=this.widget.value.getFocusedItem(),i=0;o&&(i|=4),e&&(i|=8),this._insertSuggestion(t,i)}',
      `acceptSelectedSuggestion(o,e,n=!1){let t=this.widget.value.getFocusedItem(),i=0;o&&(i|=4),(e||this.editor.hasModel()&&this.editor.getModel().getLanguageId()==="java"&&t?.item.completion.command?.$ident?.startsWith("${jdtCommand} /")&&this.editor.getOption(136).insertMode===(n?"insert":"replace"))&&(i|=8),n&&(i|=16),this._insertSuggestion(t,i)}`);
    source = replaceOne(source,
      'id:"acceptSelectedSuggestion",precondition:D.and(jr.Visible,jr.HasFocusedSuggestion),handler(s){s.acceptSelectedSuggestion(!0,!1)},kbOpts:[{primary:2,kbExpr:D.and(jr.Visible,Ee.textInputFocus),weight:YP},{primary:3,kbExpr:D.and(jr.Visible,Ee.textInputFocus,jr.AcceptSuggestionsOnEnter,jr.MakesTextEdit),weight:YP}]',
      `id:"${tabCommand}",precondition:D.and(jr.Visible,jr.HasFocusedSuggestion),handler(s){s.acceptSelectedSuggestion(!0,!1,!0)},kbOpts:{primary:2,kbExpr:D.and(jr.Visible,Ee.textInputFocus),weight:YP}}));zo(new uR({id:"acceptSelectedSuggestion",precondition:D.and(jr.Visible,jr.HasFocusedSuggestion),handler(s){s.acceptSelectedSuggestion(!0,!1)},kbOpts:{primary:3,kbExpr:D.and(jr.Visible,Ee.textInputFocus,jr.AcceptSuggestionsOnEnter,jr.MakesTextEdit),weight:YP}`);
    return source;
  }
  source = replaceOne(source,
    '\tAlternativeOverwriteConfig = 8\n}',
    '\tAlternativeOverwriteConfig = 8,\n\tRocketbrainTab = 16\n}');
  source = replaceOne(source,
    'this._commandService.executeCommand(item.completion.command.id, ...(item.completion.command.arguments ? [...item.completion.command.arguments] : [])).catch',
    `this._commandService.executeCommand(...(flags & InsertFlags.RocketbrainTab && (item.completion.command as { $ident?: string }).$ident?.startsWith('${candidateCommand} /') ? ['${candidateCommand}', item.completion.detail, 'tab'] : [item.completion.command.id, ...(item.completion.command.arguments ?? [])]) as [string, ...unknown[]]).catch`);
  source = replaceOne(source,
    'acceptSelectedSuggestion(keepAlternativeSuggestions: boolean, alternativeOverwriteConfig: boolean): void {',
    'acceptSelectedSuggestion(keepAlternativeSuggestions: boolean, alternativeOverwriteConfig: boolean, rocketbrainTab = false): void {');
  source = replaceOne(source,
    '\t\tif (alternativeOverwriteConfig) {\n\t\t\tflags |= InsertFlags.AlternativeOverwriteConfig;\n\t\t}\n\t\tthis._insertSuggestion(item, flags);',
    `\t\tif (alternativeOverwriteConfig || (this.editor.hasModel() && this.editor.getModel().getLanguageId() === 'java' && (item?.item.completion.command as { $ident?: string } | undefined)?.$ident?.startsWith('${jdtCommand} /') && this.editor.getOption(EditorOption.suggest).insertMode === (rocketbrainTab ? 'insert' : 'replace'))) {\n\t\t\tflags |= InsertFlags.AlternativeOverwriteConfig;\n\t\t}\n\t\tif (rocketbrainTab) {\n\t\t\tflags |= InsertFlags.RocketbrainTab;\n\t\t}\n\t\tthis._insertSuggestion(item, flags);`);
  source = replaceOne(source,
    "registerEditorCommand(new SuggestCommand({\n\tid: 'acceptSelectedSuggestion',",
    `registerEditorCommand(new SuggestCommand({\n\tid: '${tabCommand}',\n\tprecondition: ContextKeyExpr.and(SuggestContext.Visible, SuggestContext.HasFocusedSuggestion),\n\thandler(x) {\n\t\tx.acceptSelectedSuggestion(true, false, true);\n\t},\n\tkbOpts: {\n\t\tprimary: KeyCode.Tab,\n\t\tkbExpr: ContextKeyExpr.and(SuggestContext.Visible, EditorContextKeys.textInputFocus),\n\t\tweight,\n\t}\n}));\n\nregisterEditorCommand(new SuggestCommand({\n\tid: 'acceptSelectedSuggestion',`);
  source = replaceOne(source,
    '\tkbOpts: [{\n\t\t// normal tab\n\t\tprimary: KeyCode.Tab,\n\t\tkbExpr: ContextKeyExpr.and(SuggestContext.Visible, EditorContextKeys.textInputFocus),\n\t\tweight,\n\t}, {\n\t\t// accept on enter has special rules',
    '\tkbOpts: {\n\t\t// accept on enter has special rules');
  source = replaceOne(source,
    '\t\tweight,\n\t}],\n\tmenuOpts: [{',
    '\t\tweight,\n\t},\n\tmenuOpts: [{');
  return source;
}

module.exports = { sourcePath, sourceSha256, patchJavaCompletionAcceptance, tabCommand, candidateCommand, jdtCommand };
