// BEGIN ROCKETBRAIN SEARCH SOURCES
// What Search Everywhere finds beside files, symbols, texts and actions: the value of a sum, actions typed with a slip, and Git (IntelliJ IDEA 2026.3,
// 2026-12-31; docs/desktop-05840-search-everywhere-sources.md). The window itself is rocketbrainSearchEverywhere.ts.

/** The rows of Settings > Advanced Settings about Search Everywhere, with what the originals start with. */
export const searchEverywhereSettings = {
	waitForAll: ['rocketbrain.workbench.searchEverywhere.waitForAll', true], showNotifications: ['rocketbrain.workbench.searchEverywhere.showNotifications', true], waitTimeout: ['rocketbrain.workbench.searchEverywhere.waitTimeout', 2000],
	recentFilesFirst: ['rocketbrain.workbench.searchEverywhere.recentFilesFirst', true], showText: ['rocketbrain.workbench.searchEverywhere.showText', true], typoTolerant: ['rocketbrain.workbench.searchEverywhere.typoTolerantActions', true],
	showGitTab: ['rocketbrain.workbench.searchEverywhere.showGitTab', false]
} as const;
export type SearchEverywhereSetting = keyof typeof searchEverywhereSettings;
export interface SearchEverywhereChoices { waitForAll: boolean; showNotifications: boolean; waitTimeout: number; recentFilesFirst: boolean; showText: boolean; typoTolerant: boolean; showGitTab: boolean }
/** The settings as they are now. A value of another kind counts as none. */
export function searchEverywhereChoices(get: (key: string) => unknown): SearchEverywhereChoices {
	const made: Record<string, unknown> = {};
	for (const [name, [key, usual]] of Object.entries(searchEverywhereSettings)) { const value = get(key); made[name] = typeof value === typeof usual ? value : usual; }
	const time = made.waitTimeout as number; made.waitTimeout = Number.isFinite(time) ? Math.min(60000, Math.max(0, time)) : 2000;
	return made as unknown as SearchEverywhereChoices;
}

const calculatorFunctions: Record<string, (value: number) => number> = {
	sqrt: Math.sqrt, sin: value => Math.sin(value * Math.PI / 180), cos: value => Math.cos(value * Math.PI / 180), tan: value => Math.tan(value * Math.PI / 180)
};
/** The value of a sum such as 12*3 or sqrt(16)+1/3 with up to nine digits after the point. A number alone, and all else, has none. */
export function searchCalculation(text: string): string | undefined {
	const source = text.replace(/\s+/gu, '').toLowerCase(); if (!source || source.length > 200 || !/^[\d.+\-*/^()a-z]+$/u.test(source)) return undefined;
	let at = 0, steps = 0;
	const take = (sign: string) => source[at] === sign && !!++at;
	const sum = (): number => { let value = product(); for (;;) { if (take('+')) { value += product(); steps++; } else if (take('-')) { value -= product(); steps++; } else return value; } };
	const product = (): number => { let value = signed(); for (;;) { if (take('*')) { value *= signed(); steps++; } else if (take('/')) { value /= signed(); steps++; } else return value; } };
	const signed = (): number => take('-') ? -signed() : take('+') ? signed() : power();
	const power = (): number => { const base = part(); if (!take('^')) return base; steps++; return base ** signed(); };
	const part = (): number => {
		if (take('(')) { const value = sum(); if (!take(')')) throw Error(')'); return value; }
		const word = /^(?:\d+(?:\.\d*)?|\.\d+|[a-z]+)/u.exec(source.slice(at))?.[0]; if (!word) throw Error('part');
		at += word.length; if (/^[\d.]/u.test(word)) return Number(word);
		if (!Object.hasOwn(calculatorFunctions, word) || source[at] !== '(') throw Error('name');
		steps++; return calculatorFunctions[word](part());
	};
	try { const value = sum(); if (at < source.length || !steps || !Number.isFinite(value)) return undefined; const short = Number(value.toFixed(9)); return Object.is(short, -0) ? '0' : short.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 9 }); } catch { return undefined; }
}

/** How many letters have to be put in, taken out, changed or swapped with the next one to make one word of the other, up to `most`; more counts as most + 1. */
export function searchSlips(one: string, other: string, most: number): number {
	if (Math.abs(one.length - other.length) > most) return most + 1;
	let before: number[] = [], last = Array.from({ length: other.length + 1 }, (_, index) => index);
	for (let row = 1; row <= one.length; row++) {
		const now = [row]; let least = row;
		for (let column = 1; column <= other.length; column++) {
			let cost = Math.min(last[column] + 1, now[column - 1] + 1, last[column - 1] + (one[row - 1] === other[column - 1] ? 0 : 1));
			if (row > 1 && column > 1 && one[row - 1] === other[column - 2] && one[row - 2] === other[column - 1]) cost = Math.min(cost, before[column - 2] + 1);
			now.push(cost); least = Math.min(least, cost);
		}
		if (least > most) return most + 1; before = last; last = now;
	}
	return last[other.length];
}
/** The items whose name has every word of the query with a slip at most: one from four letters on, two from eight. The nearest come first. */
export function searchWithSlips<T>(items: readonly T[], query: string, label: (item: T) => string): T[] {
	const words = query.toLocaleLowerCase().split(/\s+/u).filter(Boolean); if (!words.some(word => word.length >= 4)) return [];
	const found: { item: T; slips: number; index: number }[] = [];
	for (const [index, item] of items.entries()) {
		const names = label(item).toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean); let slips = 0;
		const isIn = words.every(word => {
			const most = word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0; let least = most + 1;
			// The word may be the start of a longer one, as while it is typed.
			for (const name of names) for (const length of new Set([name.length, word.length - 1, word.length, word.length + 1])) if (length > 0 && length <= name.length) least = Math.min(least, searchSlips(word, name.slice(0, length), most) + (length < name.length ? .5 : 0));
			slips += least; return least < most + 1;
		});
		if (isIn) found.push({ item, slips, index });
	}
	return found.sort((a, b) => a.slips - b.slips || a.index - b.index).map(({ item }) => item);
}

export type SearchGitKind = 'hash' | 'local' | 'remote' | 'tag' | 'message';
/** The Filter of the Git tab, in the order of the original. */
export const searchGitKinds: readonly (readonly [SearchGitKind, string])[] = [['hash', 'Commit by hash'], ['local', 'Local branch'], ['remote', 'Remote branch'], ['tag', 'Tag'], ['message', 'Commit by message']];
/** A branch, a tag or a commit, with the repository it is of. */
export interface SearchGitFound { kind: SearchGitKind; name: string; commit: string; repository: string }
/** What stands in a row of Git: its sign, its text, and for a commit eight letters of its hash. */
export const searchGitParts = (item: SearchGitFound): { icon: string; label: string; right: string } => item.kind === 'hash' || item.kind === 'message' ? { icon: 'git-commit', label: item.name, right: item.commit.slice(0, 8) } : { icon: 'tag', label: item.name, right: '' };
// END ROCKETBRAIN SEARCH SOURCES
