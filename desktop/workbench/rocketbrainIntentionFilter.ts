import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { ILanguageFeaturesService } from '../../editor/common/services/languageFeatures.js';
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
let intentionsFiltered = false;
CommandsRegistry.registerCommand('rocketbrain.desktop.intentions.start', accessor => {
	if (intentionsFiltered) return;
	intentionsFiltered = true;
	const configuration = accessor.get(IConfigurationService), registry = accessor.get(ILanguageFeaturesService).codeActionProvider;
	let allow = intentionFilter(configuration.getValue(disabledIntentionsKey));
	configuration.onDidChangeConfiguration(event => { if (event.affectsConfiguration(disabledIntentionsKey)) allow = intentionFilter(configuration.getValue(disabledIntentionsKey)); });
	filterIntentions(registry as unknown as Parameters<typeof filterIntentions>[0], () => allow);
});
// END ROCKETBRAIN INTENTION FILTER
