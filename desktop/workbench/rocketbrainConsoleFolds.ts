// BEGIN ROCKETBRAIN CONSOLE FOLDS
// Which lines of a console are folded, as IntelliJ IDEA 2026.3 folds them (docs/desktop-04980-console-folding.md), and the settings
// behind it (Editor > General > Console). Nothing here touches the page.

export interface ConsoleRules {
	/** A line is folded when it contains one of `fold` and none of `except`. */
	readonly fold: readonly string[]; readonly except: readonly string[];
	/** This many frames of a stack trace are shown and the rest is folded. Without it all of them are shown. */
	readonly trace?: number;
	/** How many characters a console keeps. */
	readonly buffer: number;
}
export const consoleBuffer = 1024 * 1024;
export const consoleNoFolds: ConsoleRules = { fold: [], except: [], buffer: consoleBuffer };

// What stands in the way of the reader's own code: test frameworks and build tools first, then the JDK, then servers and languages.
// The original folds these frames, too; the pieces of text are ours. A list like it stands in package.json as the usual value of the setting.
export const consoleUsualFolds: readonly string[] = [
	'at rocketbrain.testing.', 'at org.eclipse.jdt.internal.junit',
	'at org.junit.jupiter.', 'at org.junit.platform.', 'at org.junit.vintage.', 'at org.junit.runner.JUnitCore.', 'at org.junit.runners.', 'at org.junit.rules.', 'at org.junit.internal.runners.',
	'at org.junit.internal.ComparisonCriteria.arrayEquals(', 'at org.junit.Assert.assert', 'at org.junit.Assert.fail(', 'at org.junit.Assert.failSame(', 'at org.junit.Assert.failNotSame(', 'at org.junit.Assert.internalArrayEquals(',
	'at junit.framework.Assert.assert', 'at junit.framework.Assert.fail', 'at junit.framework.TestCase.assert', 'at junit.framework.TestCase.run', 'at junit.framework.TestResult', 'at junit.framework.TestSuite.run',
	'at org.testng.TestNG.run', 'at org.testng.TestRunner.', 'at org.testng.SuiteRunner.', 'at org.testng.internal.', 'at org.mockito.internal.', 'at org.gradle.',
	'at java.base/jdk.internal.', 'at sun.reflect.', 'at java.lang.reflect.Method.invoke(', 'at java.base/java.lang.reflect.Method.invoke(', 'at java.lang.reflect.Constructor.newInstance(', 'at java.base/java.lang.reflect.Constructor.newInstance(', 'at com.sun.proxy.$Proxy',
	'at java.lang.Thread.run(', 'at java.base/java.lang.Thread.run(',
	'at java.util.concurrent.ThreadPoolExecutor', 'at java.util.concurrent.Executors$', 'at java.util.concurrent.FutureTask.', 'at java.util.concurrent.CompletableFuture$AsyncSupply.run(',
	'at java.util.stream.ReferencePipeline', 'at java.util.stream.AbstractPipeline.evaluate(', 'at java.util.stream.AbstractPipeline.copyInto(', 'at java.util.stream.AbstractPipeline.wrapAndCopyInto(',
	'at java.util.stream.ForEachOps', 'at java.util.stream.ReduceOps', 'at java.util.stream.FindOps', 'at java.util.stream.MatchOps', 'at java.util.stream.SliceOps', 'at java.util.stream.DistinctOps', 'at java.util.stream.WhileOps',
	'at java.util.Spliterators$', 'at java.util.ArrayList$ArrayListSpliterator.',
	'at java.security.AccessController.doPrivileged(', 'at java.security.ProtectionDomain$1.doIntersectionPrivilege(', 'at java.security.ProtectionDomain$JavaSecurityAccessImpl.doIntersectionPrivilege(', 'at java.rmi.', 'at sun.rmi.',
	'at java.awt.EventQueue', 'at java.awt.EventDispatchThread', 'at java.awt.event.InvocationEvent.dispatch(', 'at java.awt.LightweightDispatcher.', 'at java.awt.Window.dispatchEventImpl(', 'at java.awt.Container.dispatchEventImpl(', 'at java.awt.Container.processEvent(',
	'at java.awt.Component.dispatchEvent(', 'at java.awt.Component.dispatchEventImpl(', 'at java.awt.Component.processEvent(', 'at java.awt.Component.processMouseEvent(',
	'at javax.swing.JComponent.processMouseEvent(', 'at javax.swing.AbstractButton.fireActionPerformed(', 'at javax.swing.AbstractButton.doClick(', 'at javax.swing.AbstractButton$Handler.actionPerformed(',
	'at javax.swing.DefaultButtonModel.fireActionPerformed(', 'at javax.swing.DefaultButtonModel.setPressed(', 'at javax.swing.plaf.basic.BasicMenuItemUI',
	'at org.apache.catalina.', 'at org.apache.coyote.', 'at org.apache.tomcat.', 'at org.eclipse.jetty.server.', 'at org.eclipse.jetty.util.', 'at io.netty.channel.', 'at io.netty.handler.', 'at io.netty.util.', 'at io.ktor.',
	'at kotlinx.coroutines.', 'at groovy.', 'at org.codehaus.groovy.'];
// Methods that Groovy adds to every object: where they stand, the code of the reader has called them.
export const consoleUsualExceptions: readonly string[] = ['at org.codehaus.groovy.runtime.DefaultGroovyMethods', 'at org.codehaus.groovy.vmplugin.v5.PluginDefaultGroovyMethods.'];

// The settings of the page. The two modes have lists of their own: IntelliJ IDEA starts with the usual ones, DataGrip folds nothing.
export const consoleSettings = {
	fold: { java: 'rocketbrain.editor.consoleFoldLines', database: 'rocketbrain.editor.outputConsoleFoldLines' }, except: { java: 'rocketbrain.editor.consoleFoldExceptions', database: 'rocketbrain.editor.outputConsoleFoldExceptions' },
	traces: 'rocketbrain.editor.consoleFoldStackTraces', traceLines: 'rocketbrain.editor.consoleStackTraceLines', historySize: 'rocketbrain.editor.consoleHistorySize',
	overrideBuffer: 'rocketbrain.editor.consoleOverrideBuffer', bufferSize: 'rocketbrain.editor.consoleBufferSize', encoding: 'rocketbrain.editor.consoleEncoding',
} as const;
export const consoleSettingKeys: readonly string[] = Object.values(consoleSettings).flatMap(key => typeof key === 'string' ? [key] : Object.values(key));
const consoleNumber = (value: unknown, usual: number, least: number, most: number) => typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, Math.floor(value))) : usual;
const consoleTexts = (value: unknown, usual: readonly string[]) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').slice(0, 2000) : usual;
export function readConsoleRules(mode: 'java' | 'database', setting: (key: string) => unknown): ConsoleRules {
	const java = mode === 'java', { fold, except, traces, traceLines, overrideBuffer, bufferSize } = consoleSettings;
	return {
		fold: consoleTexts(setting(fold[mode]), java ? consoleUsualFolds : []), except: consoleTexts(setting(except[mode]), java ? consoleUsualExceptions : []),
		// Only IntelliJ IDEA has the row of the stack trace.
		...java && setting(traces) !== false && { trace: consoleNumber(setting(traceLines), 8, 0, 100000) },
		buffer: setting(overrideBuffer) === true ? consoleNumber(setting(bufferSize), 1024, 1, 102400) * 1024 : consoleBuffer,
	};
}

// A frame with the name of its module or class loader in front of the class: `java.base/`, `app//`.
const consoleModule = /^(\s*at )[^/(]*\/\/?(?=[^/(]+\((?:[^()]*:\d+|Native Method|Unknown Source)\))/u;
// The lines that count as those of a stack trace. A suppressed exception stands further to the right, and its frames are not counted.
const consoleFrame = /^\t(?:at |\.\.\. \d+ more$)/u;
const consoleContains = (texts: readonly string[]) => texts.length ? new RegExp(texts.map(text => text.replace(/[\\^$.*+?()[\]{}|/-]/gu, '\\$&')).join('|')) : undefined;
/** What stands in the place of folded lines. */
export const consoleFoldText = (kind: ConsoleFold<unknown>['kind'], count: number) => { const many = count.toLocaleString('en-US'), end = count === 1 ? '' : 's'; return kind === 'frames' ? `\t<${many} folded frame${end}>` : ` <${many} internal line${end}>`; };

/** Lines that follow each other and are folded together. `internal` stands at the end of the line `before` them, or on a line of its own; `frames` always has a line of its own and may have internal lines in it. */
export interface ConsoleFold<T> { readonly kind: 'internal' | 'frames'; readonly lines: T[]; before?: T; readonly within?: ConsoleFold<T> }
export interface ConsoleFolded<T> { readonly internal?: ConsoleFold<T>; readonly frames?: ConsoleFold<T> }
/** Internal lines that are all of the frames they stand in have no fold of their own. */
export const consoleFoldIsWhole = (fold: ConsoleFold<unknown>) => fold.within?.lines.length === fold.lines.length;
/** Takes the complete lines of a console, one after the other, and says which fold each one belongs to. */
export function createConsoleFolder<T>(rules: ConsoleRules) {
	const inside = consoleContains(rules.fold), outside = consoleContains(rules.except); let count = 0, last: { line: T } & ConsoleFolded<T> | undefined;
	const internal = (text: string) => {
		if (!inside) return false;
		const short = consoleModule.test(text) ? text.replace(consoleModule, '$1') : undefined, has = (found: RegExp) => found.test(text) || short !== undefined && found.test(short);
		return has(inside) && !(outside && has(outside));
	};
	return (line: T, text: string): ConsoleFolded<T> => {
		const before = last; count = consoleFrame.test(text) ? count + 1 : 0;
		const over = rules.trace !== undefined && count > rules.trace, now: { line: T; internal?: ConsoleFold<T>; frames?: ConsoleFold<T> } = { line };
		if (over) (now.frames = before?.frames ?? { kind: 'frames', lines: [] }).lines.push(line);
		if (internal(text)) {
			// Internal lines end where the rest of a stack trace begins or ends.
			const same = !!before && !before.frames === !over;
			(now.internal = same && before.internal || { kind: 'internal', lines: [], ...same && { before: before.line }, ...now.frames && { within: now.frames } }).lines.push(line);
		}
		last = now; return now;
	};
}

// The rules of this window. The consoles ask for them here, those of the tests, too; whoever knows the settings connects them.
export interface ConsoleFoldSource {
	rules(): ConsoleRules;
	/** Asks for the text of lines that shall be folded from now on, with `text` in the field. */
	ask?(text: string): void;
}
let consoleSource: ConsoleFoldSource | undefined;
// A console that is closed tells nobody.
const consoleHeard = new Set<WeakRef<{ refold(): void }>>();
export const consoleFolding = {
	connect(source: ConsoleFoldSource): () => void {
		consoleSource = source; consoleFolding.changed();
		return () => { if (consoleSource === source) consoleSource = undefined; };
	},
	rules: (): ConsoleRules => consoleSource?.rules() ?? consoleNoFolds,
	get ask() { const source = consoleSource; return source?.ask && ((text: string) => source.ask!(text)); },
	/** The settings were changed: the open consoles fold their text anew. */
	changed() { for (const item of [...consoleHeard]) { const open = item.deref(); if (open) open.refold(); else consoleHeard.delete(item); } },
	hear(open: { refold(): void }) { for (const item of consoleHeard) if (!item.deref()) consoleHeard.delete(item); consoleHeard.add(new WeakRef(open)); },
};
/** The list with one more text, or the same list when it is in it already. */
export const withConsoleFold = (list: readonly string[], text: string): readonly string[] => text.trim() && !list.includes(text) ? [...list, text] : list;
// END ROCKETBRAIN CONSOLE FOLDS
