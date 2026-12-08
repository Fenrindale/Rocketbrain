// BEGIN ROCKETBRAIN HOME RECENT GROUPS
export interface HomeRecentGroup {
	name: string;
	projectKeys: string[];
	expanded: boolean;
}

export function readHomeRecentGroups(raw: string | null | undefined): HomeRecentGroup[] {
	if (!raw) return [];
	try {
		const saved: unknown = JSON.parse(raw);
		if (!Array.isArray(saved)) return [];
		const names = new Set<string>();
		const assigned = new Set<string>();
		return saved.slice(0, 500).flatMap((item): HomeRecentGroup[] => {
			if (!item || typeof item !== 'object') return [];
			const group = item as Partial<HomeRecentGroup>;
			const name = typeof group.name === 'string' ? group.name.trim() : '';
			const normalized = name.toLocaleLowerCase();
			if (!name || name.length > 80 || names.has(normalized) || !Array.isArray(group.projectKeys)) return [];
			names.add(normalized);
			const keys = [...new Set(group.projectKeys.filter((key): key is string =>
				typeof key === 'string' && key.length > 1 && key.length <= 2048 && !assigned.has(key)))].slice(0, 500);
			for (const key of keys) assigned.add(key);
			return [{ name, projectKeys: keys, expanded: group.expanded !== false }];
		});
	} catch { return []; }
}
// END ROCKETBRAIN HOME RECENT GROUPS
