import { createDatabaseMiscPage } from './rocketbrainDatabaseMiscPages.js';
import type { MiscRow } from './rocketbrainDatabaseMiscPages.js';
import { gitChoice, gitDialog, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN GIT PAGE
// Settings > Version Control > Git (docs/desktop-05810-git-settings.md). The rows and their places are those of IntelliJ IDEA 2026.3
// (_local/qa-0165-claude/orig-idea/pages-0494/set-git.png and set-git2.png). What they do is in src/vcs/git-settings.js and the modules that
// read it; a row that does nothing in Rocketbrain keeps the recorded mark and is disabled.

// format: how Git signs where that is not with GPG (gpg.format).
export interface GitSigning { on: boolean; key: string; format?: string }
export interface GitSigningKeys extends GitSigning { keys: { id: string; name: string }[] }
interface GitPageContext {
	content: HTMLElement; dialogs: Pick<GitDialogHost, 'root' | 'closeDialog'>; java: boolean; folder: string | undefined;
	value(key: string): unknown; saved(key: string): unknown; stage(key: string, value: unknown): void; active(): boolean; tell(text: string): void;
	run(command: string, request: object): Promise<unknown>; pickFile(title: string): Promise<string | undefined>;
}
const gitPathKey = 'rocketbrain.git.executablePath', gitOwnPathKey = 'rocketbrain.git.projectExecutablePaths';
const gitTagChoices: readonly [string, string][] = [['auto', 'Auto (as Git is configured)'], ['sync', 'Sync (drop tags the remote lost)'], ['always', 'Always (every tag)'], ['never', 'Never']];
/** The name of a project among the paths that count for one project only (projectKey of src/vcs/git-program.js). */
export const gitProjectKey = (folder: string) => { const place = folder.replace(/\\/g, '/').replace(/\/+$/, ''); return /^(?:[a-z]:|\/\/)/i.test(place) ? place.toLowerCase() : place; };
/** The branches that were typed, with ; between them. */
export const gitBranchList = (text: string) => [...new Set(text.split(';').map(item => item.trim()).filter(Boolean))].slice(0, 200);

/** Configure GPG Key…: whether Git signs the commits of the project, and with which of the keys it finds. */
export function showGitSigning(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, found: GitSigningKeys): Promise<{ on: boolean; key: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ on: boolean; key: string }>(host, { title: 'Configure GPG Key', width: 375 }, (body, frame) => {
		const box = gitChoice(document, 'checkbox', 'Sign commits with GPG key:', found.on), list = gitPart(document, 'select', 'rb-dialog-input rb-gitd-keys'); list.size = 6; list.setAttribute('aria-label', 'GPG keys');
		// The key that is set stays, also when gpg does not know it here.
		const keys = [...found.keys, ...found.key && !found.keys.some(item => item.id.endsWith(found.key.toUpperCase()) || found.key.toUpperCase().endsWith(item.id)) ? [{ id: found.key, name: '' }] : []];
		for (const { id, name } of keys) { const option = gitPart(document, 'option', '', name ? `${name} (${id})` : id); option.value = id; option.title = option.textContent!; list.append(option); }
		list.value = keys.find(item => found.key && (item.id.endsWith(found.key.toUpperCase()) || found.key.toUpperCase().endsWith(item.id)))?.id ?? keys[0]?.id ?? '';
		body.append(box.row, list, gitPart(document, 'p', 'rb-gitd-text', found.format ? `Git signs with ${found.format} here (gpg.format). This window is for GPG keys only.` : 'Both are kept in the Git config of the project.'));
		const ready = () => {
			list.disabled = !box.input.checked || !keys.length; frame.accept.disabled = box.input.checked && (!list.value || !!found.format);
			frame.say(box.input.checked && !keys.length ? 'GPG has no secret key here that can sign.' : undefined);
		};
		box.input.addEventListener('change', ready); list.addEventListener('change', ready); ready();
		return { focus: box.input, read: () => ({ on: box.input.checked, key: list.value }) };
	});
}

export function createGitPage(host: any, ctx: GitPageContext) {
	const part = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => { const item = host.element(tag, className); if (text) item.textContent = text; return item; };
	const project = ctx.folder ? gitProjectKey(ctx.folder) : undefined;
	let about: { detected: string | null; signing: GitSigning | null } | undefined, told = '', turn = 0, isAsked = false, isChoosing = false;
	let input: HTMLInputElement | undefined, status: HTMLElement | undefined, signing: HTMLElement | undefined, sign: HTMLButtonElement | undefined;

	const ask = async <T>(op: string, details: object = {}): Promise<T> => {
		const answer = await ctx.run('rocketbrain.gitWindow.request', { op, ...details }) as { value?: T; error?: string } | undefined;
		if (!answer || answer.error) throw Error(answer?.error ?? 'Git did not answer.');
		return answer.value as T;
	};
	const paths = (): Record<string, unknown> => { const value = ctx.value(gitOwnPathKey); return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; };
	const isOwn = () => project !== undefined && Object.prototype.hasOwnProperty.call(paths(), project);
	const shown = () => { const value = isOwn() ? paths()[project!] : ctx.value(gitPathKey); return typeof value === 'string' ? value : ''; };
	const setPath = (text: string) => { if (isOwn()) ctx.stage(gitOwnPathKey, { ...paths(), [project!]: text }); else ctx.stage(gitPathKey, text); turn++; told = ''; if (status) status.textContent = ''; };
	// The path in the field goes with the box when it is ticked, and the one of all projects keeps what it was.
	const setOwn = (on: boolean) => {
		const text = shown(), { [project!]: _gone, ...rest } = paths(); turn++; told = '';
		if (on) { ctx.stage(gitOwnPathKey, { ...rest, [project!]: text }); ctx.stage(gitPathKey, ctx.saved(gitPathKey) ?? ''); } else ctx.stage(gitOwnPathKey, rest);
		page.render(); page.controls.get(gitOwnPathKey)?.focus();
	};
	const test = async () => {
		const now = ++turn; told = 'Starting Git…'; page.render(); let text = 'Git could not be started.';
		try {
			const checked = await ctx.run('rocketbrain.git.testExecutable', { path: shown() }) as { status?: string; version?: string; message?: string } | undefined;
			text = checked?.status === 'available' ? checked.version ? `Git version is ${checked.version.replace(/^git version /i, '')}` : 'Git is available.' : checked?.message || text;
		} catch { /* the text says so */ }
		if (now === turn && ctx.active()) { told = text; page.render(); }
	};
	const browse = async () => {
		const file = await ctx.pickFile('Select Git executable'); if (!file || !ctx.active()) return;
		setPath(file); if (input) input.value = file;
	};
	// What the extension knows comes a little later, and the page is not drawn again for it: somebody may be typing by then.
	const say = () => {
		if (input) input.placeholder = about ? about.detected ? `Auto-detected: ${about.detected}` : 'Git was not found on the path' : '';
		if (signing) signing.textContent = !about ? '' : !about.signing ? 'The project has no Git repository' : about.signing.on ? `Commits are signed with ${about.signing.key || 'the usual key'}` : 'Commits are not signed';
		if (sign) sign.disabled = !about?.signing || isChoosing;
	};
	const configure = async () => {
		isChoosing = true; say();
		try {
			const choice = await showGitSigning(ctx.dialogs, await ask<GitSigningKeys>('signingKeys'));
			if (choice) about = { detected: about?.detected ?? null, signing: await ask<GitSigning>('setSigning', choice) };
		} catch (error) { ctx.tell((error as Error).message); } finally { isChoosing = false; say(); }
	};

	const rows = (): MiscRow[] => {
		// The originals' places: y of the middle of a row in the window of the recorded page, and boxes 4 px inside their bounds. The result of Test
		// moves the rows below it.
		const wide = ctx.java ? 0 : 14, more = told ? 24 : 0, heading = (y: number) => y - 90 + more, box = (y: number) => y - 93 + more, field = (y: number) => y - 98 + more, note = (y: number) => y - 89 + more;
		const flag = (y: number, text: string, key: string, checked: boolean, left = 20): MiscRow => ({ kind: 'box', text, top: box(y), left, checked, setting: { key } });
		const off = (y: number, text: string, checked: boolean, left = 20): MiscRow => ({ kind: 'box', text, top: box(y), left, checked });
		// A name of something that can be changed.
		const word = (y: number, name: string, left: number): MiscRow => ({ kind: 'own', top: heading(y), left, make: () => part('span', 'rb-dbmisc-text rb-gitpage-word', name) });
		const one = (y: number, text: string, left: number, key: string, on: string, checked: boolean): MiscRow => ({ kind: 'radio', text, top: box(y), left, checked, setting: { key, on } });
		return [
			{ kind: 'own', top: 8, left: 0, make: () => part('span', 'rb-dbmisc-text rb-gitpage-word', 'Path to Git executable:') },
			{ kind: 'own', top: 0, left: 132, width: 377 + wide, height: 34, make: () => {
				const holder = part('div', 'rb-gitpage-path'), choose = part('button', 'rb-gitpage-browse codicon codicon-folder'), text = input = part('input', 'rb-settings-input');
				text.type = 'text'; text.value = shown(); text.setAttribute('aria-label', 'Path to Git executable'); text.setAttribute('spellcheck', 'false'); text.addEventListener('input', () => setPath(text.value)); page.controls.set(gitPathKey, text);
				choose.type = 'button'; choose.title = 'Browse…'; choose.setAttribute('aria-label', 'Browse Git executable');
				choose.addEventListener('click', () => void browse().catch(() => ctx.tell('Could not select the Git executable.'))); holder.append(text, choose); return holder;
			} },
			{ kind: 'button', text: 'Test', top: 0, left: 519 + wide, width: 78, run: () => void test() },
			{ kind: 'own', top: 34, left: 132, make: () => {
				const label = part('label', 'rb-dbmisc-box'), own = part('input', 'rb-dbmisc-check'); own.type = 'checkbox'; own.checked = isOwn(); own.disabled = project === undefined; if (project !== undefined) label.classList.add('rb-dbmisc-live');
				own.addEventListener('change', () => setOwn(own.checked)); page.controls.set(gitOwnPathKey, own); label.append(own, part('span', 'rb-dbmisc-label', 'Set this path only for the current project')); return label;
			} },
			{ kind: 'own', top: 61, left: 136, width: 440 + wide, make: () => { status = part('span', 'rb-gitpage-status', told); status.setAttribute('role', 'status'); status.title = told; return status; } },
			off(159, 'Automatically exclude ignored directories from the analysis', false, -4),

			{ kind: 'heading', text: 'Commit', top: heading(208), width: 597 + wide },
			off(236, 'Enable staging area', false), { kind: 'comment', text: 'Rocketbrain keeps changelists and has no staging area.', top: note(259), left: 48 },
			flag(288, 'Warn if CRLF line separators are about to be committed', 'rocketbrain.git.warnCrlf', true),
			flag(317, 'Warn when committing in detached HEAD or during rebase', 'rocketbrain.git.warnDetachedHead', true),
			{ kind: 'box', text: 'Warn when committing files larger than', top: box(351), left: 20, checked: true, room: 245, setting: { key: 'rocketbrain.git.warnLargeFiles' } },
			{ kind: 'field', text: '', aria: 'Size of a large file in MB', top: field(351), at: 266, width: 110, spinner: true, enabledBy: 'rocketbrain.git.warnLargeFiles', setting: { key: 'rocketbrain.git.largeFileSize', read: value => String(value ?? 50),
				write: (text, current) => /^\s*\d+\s*$/.test(text) ? Math.min(100000, Math.max(1, Number(text))) : current } },
			word(351, 'MB', 379),
			flag(386, 'Warn when committing files with names that might cause issues on other systems', 'rocketbrain.git.warnFileNames', true),
			flag(415, "Add the 'cherry-picked from <hash>' suffix when picking commits pushed to protected branches", 'rocketbrain.git.cherryPickSuffix', true),
			{ kind: 'own', top: field(450), left: 21, width: 146, make: () => { sign = part('button', 'rb-clone-button rb-dbmisc-button', 'Configure GPG Key…'); sign.type = 'button'; sign.addEventListener('click', () => void configure()); return sign; } },
			{ kind: 'own', top: note(451), left: 180, width: 410 + wide, make: () => signing = part('span', 'rb-dbmisc-comment') },

			{ kind: 'heading', text: 'Push', top: heading(505), width: 597 + wide },
			flag(533, 'Auto-update if push of the current branch was rejected', 'rocketbrain.git.updateRejectedPush', false),
			flag(562, 'Show Push dialog for Commit and Push', 'rocketbrain.git.showPushDialog', true),
			{ kind: 'box', text: 'Show Push dialog only when committing to protected branches', top: box(591), left: 44, checked: false, setting: { key: 'rocketbrain.git.showPushDialogForProtected' }, enabledBy: 'rocketbrain.git.showPushDialog' },
			{ kind: 'field', text: 'Protected branches:', top: field(626), at: 133, width: 467 + wide, icons: ['screen-full'], setting: { key: 'rocketbrain.git.protectedBranches', read: value => Array.isArray(value) ? value.join(';') : '', write: gitBranchList } },
			off(660, 'Load branch protection rules from GitHub', false, 44), { kind: 'comment', text: 'Rocketbrain knows the branches above only.', top: note(682), left: 72 },

			{ kind: 'heading', text: 'Update', top: heading(732), width: 597 + wide },
			word(761, 'Update method:', 24), one(761, 'Merge', 122, 'rocketbrain.git.updateMethod', 'merge', true), one(761, 'Rebase', 196, 'rocketbrain.git.updateMethod', 'rebase', false),
			word(790, 'Clean working tree using:', 24), one(790, 'Stash', 184, 'rocketbrain.git.cleanWorkingTree', 'stash', false), one(790, 'Shelve', 254, 'rocketbrain.git.cleanWorkingTree', 'shelve', true),
			{ kind: 'combo', text: 'Filter "Update Project" information by paths:', top: field(819), value: 'All', at: 266, width: 76 },
			{ kind: 'box', text: 'Fetch remote changes automatically', top: box(848), left: 20, checked: false, setting: { key: 'git.autofetch', test: value => value === true || value === 'all', change: (_value, checked) => checked } },
			off(877, 'Check remote for incoming changes', false),
			{ kind: 'combo', text: 'Fetch tags:', top: field(931), nameLeft: 0, at: 71, width: 260, value: gitTagChoices[0][1], setting: { key: 'rocketbrain.git.fetchTags', choices: gitTagChoices.map(([, label]) => label),
				read: value => (gitTagChoices.find(([name]) => name === value) ?? gitTagChoices[0])[1], write: label => (gitTagChoices.find(([, text]) => text === label) ?? gitTagChoices[0])[0] } },
			off(966, 'Use credential helper', false, -4),

			{ kind: 'heading', text: 'Stash', top: heading(1015), width: 597 + wide },
			off(1044, 'Combine stashes and shelves in one tab', false),
			word(1073, 'Show Diff compares a stashed file:', 24),
			one(1098, 'With the local version of a file', 44, 'rocketbrain.git.stashDiff', 'local', true), one(1127, 'With the parent commit', 44, 'rocketbrain.git.stashDiff', 'parent', false),
		];
	};
	const page = createDatabaseMiscPage(host, { content: ctx.content, title: 'Version Control › Git', className: 'rb-gitpage', height: 1090, rows, value: ctx.value, stage: ctx.stage, saved: ctx.saved });
	const draw = page.render;
	page.render = () => {
		draw(); say(); if (isAsked) return; isAsked = true;
		void ask<{ detected: string | null; signing: GitSigning | null }>('gitAbout').then(found => { about = found; if (ctx.active()) say(); }, () => undefined);
	};
	return page;
}
// END ROCKETBRAIN GIT PAGE
