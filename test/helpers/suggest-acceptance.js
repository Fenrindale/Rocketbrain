'use strict';

// What Enter and Tab do in the suggestion list of the editor: the places of Code OSS that desktop/java-completion-acceptance.cjs changes, as
// its source and as its compiled file have them, with just enough around them to run.

const vm = require('node:vm');
const esbuild = require('esbuild');
const { patchJavaCompletionAcceptance, tabCommand } = require('../../desktop/java-completion-acceptance.cjs');

const compiled = [
  'a.push(this._commandService.executeCommand(r.completion.command.id,...r.completion.command.arguments?[...r.completion.command.arguments]:[]).catch',
  'acceptSelectedSuggestion(o,e){let t=this.widget.value.getFocusedItem(),i=0;o&&(i|=4),e&&(i|=8),this._insertSuggestion(t,i)}',
  'id:"acceptSelectedSuggestion",precondition:D.and(jr.Visible,jr.HasFocusedSuggestion),handler(s){s.acceptSelectedSuggestion(!0,!1)},kbOpts:[{primary:2,kbExpr:D.and(jr.Visible,Ee.textInputFocus),weight:YP},{primary:3,kbExpr:D.and(jr.Visible,Ee.textInputFocus,jr.AcceptSuggestionsOnEnter,jr.MakesTextEdit),weight:YP}]'
].join('\n');

const source = `const enum InsertFlags {
	None = 0,
	KeepAlternativeSuggestions = 4,
	AlternativeOverwriteConfig = 8
}
export class Controller {
	widget: any; editor: any; _commandService: any;
	_run(item: any, flags: number): any {
		return this._commandService.executeCommand(item.completion.command.id, ...(item.completion.command.arguments ? [...item.completion.command.arguments] : [])).catch((error: any) => { throw error; });
	}
	acceptSelectedSuggestion(keepAlternativeSuggestions: boolean, alternativeOverwriteConfig: boolean): void {
		const item = this.widget.value.getFocusedItem();
		let flags = 0;
		if (keepAlternativeSuggestions) {
			flags |= InsertFlags.KeepAlternativeSuggestions;
		}
		if (alternativeOverwriteConfig) {
			flags |= InsertFlags.AlternativeOverwriteConfig;
		}
		this._insertSuggestion(item, flags);
	}
	_insertSuggestion(item: any, flags: number): void { taken.push(flags); }
}
registerEditorCommand(new SuggestCommand({
	id: 'acceptSelectedSuggestion',
	handler(x) {
		x.acceptSelectedSuggestion(true, false);
	},
	kbOpts: [{
		// normal tab
		primary: KeyCode.Tab,
		kbExpr: ContextKeyExpr.and(SuggestContext.Visible, EditorContextKeys.textInputFocus),
		weight,
	}, {
		// accept on enter has special rules
		primary: KeyCode.Enter,
		weight,
	}],
	menuOpts: [{
	}]
}));
`;

/** The source of Code OSS after its patch, run: the class and the two commands of the keys. taken gets the flags of what is inserted. */
function loadSource(patched, taken = []) {
  const commands = [], module_ = { exports: {} }, stand = { taken, registerEditorCommand: command => commands.push(command), SuggestCommand: class { constructor(options) { Object.assign(this, options); } }, KeyCode: { Tab: 'Tab', Enter: 'Enter' }, ContextKeyExpr: { and: () => true }, SuggestContext: {}, EditorContextKeys: {}, EditorOption: { suggest: 'suggest' }, weight: 1 };
  new Function('module', 'exports', ...Object.keys(stand), esbuild.transformSync(patched, { loader: 'ts', format: 'cjs' }).code)(module_, module_.exports, ...Object.values(stand));
  return { Controller: module_.exports.Controller, commands };
}

/** Enter and Tab on a completion of the list, in both forms of Code OSS: { source, compiled }, each (key, completion) => what its command answers. */
function suggestControllers(commandService) {
  const dress = (controller, completion, insertItem) => Object.assign(controller, { widget: { value: { getFocusedItem: () => ({ item: { completion }, index: 0, model: {} }) } }, editor: { hasModel: () => true, getModel: () => ({ getLanguageId: () => 'java' }), getOption: () => ({ insertMode: 'insert' }) }, _commandService: commandService, _insertSuggestion: insertItem });
  const { Controller, commands } = loadSource(patchJavaCompletionAcceptance(source)), text = patchJavaCompletionAcceptance(compiled, true);
  const method = /acceptSelectedSuggestion\(o,e,n=!1\)\{[^}]+\}/u.exec(text)[0], call = /a\.push\((this\._commandService\.executeCommand\(.*\))\.catch/u.exec(text)[1];
  return {
    async source(key, completion) { const controller = new Controller(); let done; dress(controller, completion, (focused, flags) => { done = controller._run(focused.item, flags); }); commands.find(({ id }) => id === (key === 'Tab' ? tabCommand : 'acceptSelectedSuggestion')).handler(controller); return done; },
    async compiled(key, completion) { const controller = vm.runInNewContext(`({${method}})`), run = new Function('r', 'e', `return ${call};`); let done; dress(controller, completion, (focused, flags) => { done = run.call(controller, focused.item, flags); }); controller.acceptSelectedSuggestion(true, false, key === 'Tab'); return done; }
  };
}

module.exports = { compiled, loadSource, source, suggestControllers };
