import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { ILanguageFeaturesService } from '../../editor/common/services/languageFeatures.js';
import { LightBulbWidget } from '../../editor/contrib/codeAction/browser/lightBulbWidget.js';
import { listsIntentions } from './rocketbrainIntentionPopup.js';
import type { IntentionItem } from './rocketbrainIntentionPopup.js';
import { disabledIntentionsKey, intentionFilter } from './rocketbrainIntentionsPage.js';

// BEGIN ROCKETBRAIN INTENTION FILTER
// What is turned off under Editor > Intentions (rocketbrainIntentionsPage.ts) is left out of the actions of Alt+Enter and of the bulb.

interface ActionList { actions: readonly { title: string }[]; dispose(): void }
interface ActionProvider { provideCodeActions(model: { getLanguageId(): string }, ...rest: unknown[]): ActionList | null | undefined | Promise<ActionList | null | undefined> }
// Every place that shows actions asks the registry for the providers of a file; each of them answers without what is turned off.
export function filterIntentions(registry: { all(model: never): ActionProvider[] }, allowed: () => (language: string, title: string) => boolean): { dispose(): void } {
	const all = registry.all, wrapped = new WeakMap<ActionProvider, ActionProvider>();
	const wrap = (provider: ActionProvider): ActionProvider => {
		let own = wrapped.get(provider);
		if (!own) {
			own = Object.create(provider, { provideCodeActions: { value: async (model: { getLanguageId(): string }, ...rest: unknown[]) => {
				const list = await provider.provideCodeActions(model, ...rest), allow = allowed(), language = model.getLanguageId();
				if (!list?.actions || list.actions.every(action => allow(language, action.title))) return list;
				return { actions: list.actions.filter(action => allow(language, action.title)), dispose: () => list.dispose() };
			} } }) as ActionProvider;
			wrapped.set(provider, own);
		}
		return own;
	};
	registry.all = function (model) { return all.call(registry, model).map(wrap); };
	return { dispose: () => { registry.all = all; } };
}
interface BulbWidget { getPosition(): { position: { lineNumber: number; column: number } | null } | null; _editor: { getModel(): (Parameters<typeof listsIntentions>[1] & { getLineContent(line: number): string }) | null; getSelection(): { isEmpty(): boolean; getPosition(): { lineNumber: number; column: number } } | null }; hide(): void; gutterHide(): void; update(actions: { validActions: readonly IntentionItem[] }, ...rest: unknown[]): void }
// The list of Alt+Enter leaves out what the original does not offer, and opens nothing where that is all. Code OSS lights its bulb for these
// actions too: it goes out there, as nothing would open behind it.
// It also goes out where Code OSS would draw it over the first letter of a line. A line without a free place before it has its bulb in the
// gutter, but not when a mark of a run or a breakpoint stands there.
export function dimIntentionBulb(widget: { prototype: BulbWidget }): { dispose(): void } {
	const own = widget.prototype, update = own.update;
	own.update = function (actions, ...rest) {
		const model = this._editor.getModel(), selection = this._editor.getSelection();
		if (!model || listsIntentions(actions.validActions, model, selection?.isEmpty() ? selection.getPosition() : undefined)) {
			update.call(this, actions, ...rest);
			const at = this.getPosition()?.position; if (at && /^ ?\S/u.test(model?.getLineContent(at.lineNumber).slice(at.column - 1) ?? '')) this.hide();
			return;
		}
		this.gutterHide(); this.hide();
	};
	return { dispose: () => { own.update = update; } };
}
let intentionsFiltered = false;
CommandsRegistry.registerCommand('rocketbrain.desktop.intentions.start', accessor => {
	if (intentionsFiltered) return;
	intentionsFiltered = true;
	const configuration = accessor.get(IConfigurationService), registry = accessor.get(ILanguageFeaturesService).codeActionProvider;
	let allow = intentionFilter(configuration.getValue(disabledIntentionsKey));
	configuration.onDidChangeConfiguration(event => { if (event.affectsConfiguration(disabledIntentionsKey)) allow = intentionFilter(configuration.getValue(disabledIntentionsKey)); });
	filterIntentions(registry as unknown as Parameters<typeof filterIntentions>[0], () => allow);
	dimIntentionBulb(LightBulbWidget as unknown as Parameters<typeof dimIntentionBulb>[0]);
});
// END ROCKETBRAIN INTENTION FILTER
