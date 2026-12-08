// BEGIN ROCKETBRAIN HOME RECENT ICONS
export const homeProjectIconMaxFileBytes = 256 * 1024;
export const homeProjectIconMaxDataUrlLength = 24 * 1024;
export const homeProjectIconMaxSaved = 100;
export const homeProjectIconPngPattern = /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/;

export function readHomeRecentIcons(raw: string | null | undefined): Map<string, string> {
	const icons = new Map<string, string>();
	if (!raw || raw.length > 3_000_000) return icons;
	try {
		const saved: unknown = JSON.parse(raw);
		if (!Array.isArray(saved)) return icons;
		for (const entry of saved.slice(0, homeProjectIconMaxSaved)) {
			if (!Array.isArray(entry) || typeof entry[0] !== 'string' || entry[0].length > 1024 ||
				typeof entry[1] !== 'string' || entry[1].length > homeProjectIconMaxDataUrlLength ||
				!homeProjectIconPngPattern.test(entry[1])) continue;
			icons.set(entry[0], entry[1]);
		}
	} catch { /* Ignore damaged saved icon data. */ }
	return icons;
}
// END ROCKETBRAIN HOME RECENT ICONS
