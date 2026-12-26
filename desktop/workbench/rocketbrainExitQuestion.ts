import { gitChoice, gitDialog, gitPart, showGitConfirm, type GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN EXIT QUESTION
// The question before the IDE ends, as DataGrip 2026.3 has it (docs/desktop-04970-exit-question.md). The box of Code OSS came only while a
// key was held down; desktop/exit-question.cjs takes it away and lets the window ask here. An open transaction is not named, as in the
// original, and what was typed is kept by Code OSS whatever is answered: its copies are written after the last question.

export interface ExitQuestionHost {
	readonly root: HTMLElement;
	/** The number of this window. */
	readonly id: number;
	focusBack?(previous: HTMLElement | null): void;
	/** Settings › System Settings › Confirm before exiting the IDE, and the check box that turns it off. */
	asks(): boolean;
	dontAsk(): Promise<unknown>;
	/** Without a project there is nothing to leave. */
	hasProject(): boolean;
	/** A statement or a task that somebody started runs here. */
	isBusy(): boolean;
	/** The names of the programs that end with this window. */
	programs(): readonly string[];
	read(key: string): string | null;
	write(key: string, value: string): void;
	windowCount(): Promise<number>;
	/** The setting of Code OSS that opens every folder in a window of its own, unless somebody asks for this one. */
	opensBeside(): boolean;
	/** The addresses of what is open in the windows, this one too. */
	openFolders(): Promise<readonly string[]>;
	/** The question of a window that is minimized or behind another one is seen. */
	bringToFront(): Promise<unknown>;
	quit(): Promise<unknown>;
	command(id: string, run: () => unknown): void;
}

/** Where the tabs of the Run window keep that they no longer ask (debugAskStorageKey of rocketbrainDebugConnect.ts, which loads too much for the window of Code OSS). */
export const exitProgramsKey = 'rocketbrain.workbench.runQuestions.v1';
const exitProgramsKept = (raw: string | null): Record<string, unknown> => { try { return JSON.parse(raw ?? '{}') ?? {}; } catch { return {}; } };
/** Settings › System Settings › When closing a tool window with a running process: whether it is asked, and what is kept for the answer. */
export const asksPrograms = (raw: string | null): boolean => exitProgramsKept(raw).terminate !== false;
export const keepAsksPrograms = (raw: string | null, asks: boolean): string => JSON.stringify({ ...exitProgramsKept(raw), terminate: asks });
const exitChannelName = 'rocketbrain.exit-question.v1', exitAnswerWait = 300, exitAgreedFor = 10_000;
// The reasons for which Code OSS ends a window (ShutdownReason).
const exitCloses = 1, exitReloads = 3;

interface FolderOpening { readonly forceNewWindow?: boolean; readonly forceReuseWindow?: boolean }
let exitQuestionOfWindow: { beforeShutdown(reason: number): Promise<boolean> | undefined; beforeOpening(folder: { toString(): string }, options: FolderOpening): Promise<boolean> | undefined } | undefined;
/** The window of Code OSS asks this before it ends. True keeps it open; without an answer there is nothing to ask. */
export const askBeforeShutdown = (reason: number): Promise<boolean> | undefined => exitQuestionOfWindow?.beforeShutdown(reason);
/**
 * vscode.openFolder of Code OSS asks this before it opens a folder. Its window says nothing when it stays because of a running program, and whoever
 * opened the folder has noted things for the new project then. True answers him that nothing was opened.
 */
export const askBeforeOpening = (folder: { toString(): string }, options: FolderOpening): Promise<boolean> | undefined => exitQuestionOfWindow?.beforeOpening(folder, options);

function showExitProgram(host: Pick<GitDialogHost, 'root' | 'layer' | 'closeDialog' | 'focusBack'>, name: string): Promise<{ again: boolean } | undefined> {
	return gitDialog(host, { title: `Process '${name}' Is Running`, width: 440, ok: 'Terminate', mark: 'warning', text: `Do you want to terminate the process '${name}'?` }, body => {
		const box = gitChoice(host.root.ownerDocument, 'checkbox', 'Don\'t ask again', false); body.append(box.row);
		return { read: () => ({ again: !box.input.checked }) };
	});
}

export function connectExitQuestion(host: ExitQuestionHost): { dispose(): void } {
	const view = host.root.ownerDocument.defaultView!;
	/**
	 * Shows a question in a layer beside the root, over everything in there: a window of its own, as Data Sources and Drivers, and the page of the
	 * first start take the input from all that is in the root. What is open below stays open, with what was typed in it, when the answer is Cancel.
	 * A message of Code OSS keeps the keys for itself, so the question waits until it is answered, whichever of the two came first. Any other dialog
	 * that opens meanwhile stays below and has the focus afterwards: Enter must not answer what nobody sees.
	 */
	const over = async <T>(show: (dialogs: GitDialogHost) => Promise<T>): Promise<T> => {
		const root = host.root, document = root.ownerDocument, layer = gitPart(document, 'div', `${root.className} rb-exit-layer`); let inside: HTMLElement | undefined, below: HTMLElement | undefined;
		const waits = () => !root.inert && [...root.children].some(child => child.classList.contains('monaco-dialog-modal-block'));
		const back = () => (inside?.isConnected ? inside : layer.querySelector<HTMLElement>('.rb-dialog-primary'))?.focus();
		const sync = () => { if (layer.hidden !== waits()) { layer.hidden = !layer.hidden; if (!layer.hidden) back(); } };
		const focused = (event: Event) => {
			const target = event.target as HTMLElement; sync(); if (layer.hidden || !layer.firstElementChild) return;
			if (layer.contains(target)) inside = target; else { if (target.closest('[aria-modal="true"]')) below = target; back(); }
		};
		layer.hidden = waits(); (root.parentElement ?? root).append(layer);
		const watch = view.MutationObserver && new view.MutationObserver(sync); watch?.observe(root, { childList: true }); document.addEventListener('focusin', focused);
		try { return await show({ root, layer, closeDialog: undefined, ...host.focusBack && { focusBack: host.focusBack } } as Partial<GitDialogHost> as GitDialogHost); }
		finally { watch?.disconnect(); document.removeEventListener('focusin', focused); layer.remove(); if (below?.isConnected) below.focus(); }
	};
	// Alt+F4 while the question is open does not open it twice.
	const once = (ask: () => Promise<boolean>) => { let open: Promise<boolean> | undefined; return () => open ??= ask().finally(() => { open = undefined; }); };
	const asksProgram = () => asksPrograms(host.read(exitProgramsKey));
	const front = () => { if (!host.root.ownerDocument.hasFocus()) void host.bringToFront().catch(() => undefined); };

	// Exit ends all windows, so the others are asked what they have. One that does not answer counts as a project in which nothing runs.
	let heard: ((other: { isBusy?: boolean; hasProject?: boolean }) => void) | undefined, channel: BroadcastChannel | undefined;
	try { channel = view.BroadcastChannel && new view.BroadcastChannel(exitChannelName); } catch { /* Only this window is known. */ }
	if (channel) channel.onmessage = ({ data }) => {
		if (data?.kind === 'ask' && data.from !== host.id) channel!.postMessage({ kind: 'answer', to: data.from, isBusy: host.isBusy(), hasProject: host.hasProject() });
		else if (data?.kind === 'answer' && data.to === host.id) heard?.(data);
	};
	const others = async () => {
		const found = { isBusy: false, hasProject: false }; let left = await host.windowCount() - 1; if (left < 1) return found;
		if (!channel) return { ...found, hasProject: true };
		return new Promise<typeof found>(resolve => {
			const done = () => { view.clearTimeout(timer); heard = undefined; resolve(found); }, timer = view.setTimeout(() => { found.hasProject = true; done(); }, exitAnswerWait);
			heard = other => { found.isBusy ||= other.isBusy === true; found.hasProject ||= other.hasProject === true; if (found.isBusy || !--left) done(); };
			channel!.postMessage({ kind: 'ask', from: host.id });
		});
	};

	const confirm = once(async () => {
		const other = await others(), isBusy = host.isBusy() || other.isBusy; if (!isBusy && !(host.asks() && (host.hasProject() || other.hasProject))) return true;
		front();
		const answer = await over(dialogs => showGitConfirm(dialogs, { title: 'Confirm Exit', ok: 'Exit', again: !isBusy,
			text: isBusy ? 'Background tasks are running. Are you sure you want to stop them and exit?' : 'Are you sure you want to exit?' }));
		// Settings that cannot be written keep nobody here, and the programs are asked about all the same.
		if (answer && !answer.again) await host.dontAsk().catch(() => undefined);
		return !!answer;
	});
	// Nothing is ended before all are answered. What was agreed to a moment ago for an end that follows is not asked again.
	const agreed = new Set<string>(); let agreedUntil = 0;
	const endPrograms = once(async () => {
		for (const name of host.programs()) {
			if (!asksProgram()) break;
			if (!host.programs().includes(name) || Date.now() < agreedUntil && agreed.has(name)) continue;
			front(); const answer = await over(dialogs => showExitProgram(dialogs, name)); if (!answer) return false;
			agreed.add(name);
			if (!answer.again) host.write(exitProgramsKey, keepAsksPrograms(host.read(exitProgramsKey), false));
		}
		return true;
	});
	/** Asks before something is prepared for the end of this window. False after Cancel. */
	const mayEnd = async () => { agreed.clear(); agreedUntil = 0; const may = await endPrograms().catch(() => true); if (may) agreedUntil = Date.now() + exitAgreedFor; return may; };

	const own = { beforeShutdown(reason: number) {
		if (reason === exitReloads) return undefined;
		const mayAsk = reason === exitCloses && (host.isBusy() || host.asks() && host.hasProject());
		if (!mayAsk && !(host.programs().length && asksProgram())) return undefined;
		// A question that fails must not hold the window for ever.
		return (async () => mayAsk && await host.windowCount() < 2 && !await confirm() || !await endPrograms())().catch(() => false);
	},
	beforeOpening(folder: { toString(): string }, { forceNewWindow, forceReuseWindow }: FolderOpening) {
		if (!forceReuseWindow && (forceNewWindow || host.opensBeside()) || !(host.programs().length && asksProgram())) return undefined;
		// Code OSS only brings the window forward that has the folder already.
		const place = (address: string) => address.replace(/\/$/u, '').toLowerCase();
		return host.openFolders().catch(() => []).then(async open => !open.some(address => place(address) === place(String(folder))) && !await mayEnd());
	} };
	exitQuestionOfWindow = own;
	host.command('rocketbrain.desktop.endPrograms', mayEnd);
	host.command('rocketbrain.desktop.exit', async () => { if (await confirm().catch(() => true)) await host.quit(); });
	return { dispose() { if (exitQuestionOfWindow === own) exitQuestionOfWindow = undefined; if (channel) channel.onmessage = null; channel?.close(); } };
}
// END ROCKETBRAIN EXIT QUESTION
