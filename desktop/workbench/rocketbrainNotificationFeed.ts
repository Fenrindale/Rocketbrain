// BEGIN ROCKETBRAIN NOTIFICATION FEED
// What the Notifications tool window lists (src/db/notifications-vscode.js) and what its bell says: a notification is new until the window was
// open, and keeps its point in the list until the window is closed again or Mark All Notifications as Read. docs/desktop-06010-tool-windows.md.
interface FeedItem { severity: number; message?: { raw?: string; linkedText?: { nodes?: readonly (string | { label: string; href: string })[] } }; source?: string; close(): void }
interface FeedModel { notifications: FeedItem[]; onDidChangeNotification?(listener: () => void): { dispose(): void } }
export interface FeedRow { id: number; severity: number; message: string; source: string; isNew?: true; parts?: (string | { label: string })[] }
export interface NotificationFeedHost {
	// The notification service of Code OSS, whose model has them all.
	readonly service: unknown;
	// How the links of our own balloons begin, and what opens the file of such a link.
	readonly link: string; open(at: number): void;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	isShown(): boolean;
	// The button of the window on the tool window bar, and the bell of the status bar.
	button(): HTMLElement | undefined;
	bell(look: { text: string; tooltip: string; ariaLabel: string }): { dispose(): void } | undefined;
}
export function connectNotificationFeed(host: NotificationFeedHost) {
	const ids = new WeakMap<object, number>(), noticed = new WeakSet<object>(), read = new WeakSet<object>(), drops: { dispose(): void }[] = [];
	let last = 0, wasShown = false, said = '', bell: { dispose(): void } | undefined;
	const model = (): FeedModel | undefined => { const found = (host.service as { model?: unknown }).model; return found && typeof found === 'object' && 'notifications' in found && Array.isArray(found.notifications) ? found as FeedModel : undefined; };
	const listed = () => (model()?.notifications ?? []).slice(0, 200).filter(item => item && typeof item === 'object' && typeof item.message?.raw === 'string');
	const byId = (id: unknown) => listed().find(item => ids.get(item) === id);
	// Runs with every change of the list and whenever the tool window buttons are drawn.
	const update = () => {
		const all = listed(), isShown = host.isShown(); if (wasShown && !isShown) for (const item of all) read.add(item);
		wasShown = isShown; if (isShown) for (const item of all) noticed.add(item);
		const count = all.filter(item => !noticed.has(item)).length, tooltip = count ? `${count} new notification${count === 1 ? '' : 's'}` : 'No new notifications';
		host.button()?.classList.toggle('rb-tool-unread', count > 0); if (tooltip === said) return;
		said = tooltip; const before = bell; bell = host.bell({ text: count ? '$(bell-dot)' : '$(bell)', tooltip, ariaLabel: 'Notifications' }); before?.dispose();
	};
	const snapshot = (): { available: boolean; notifications: FeedRow[] } => model() ? { available: true, notifications: listed().map(item => {
		let id = ids.get(item); if (id === undefined) ids.set(item, id = ++last);
		const nodes = item.message!.linkedText?.nodes, isLinked = nodes?.some(node => typeof node === 'object' && node.href.startsWith(host.link));
		return { id, severity: item.severity, message: item.message!.raw!.slice(0, 1000), source: typeof item.source === 'string' ? item.source.slice(0, 120) : '', ...!read.has(item) ? { isNew: true as const } : {},
			...isLinked ? { parts: nodes!.map(node => typeof node === 'string' ? node : { label: node.label }) } : {} };
	}) } : { available: false, notifications: [] };
	const commands: Record<string, (...args: unknown[]) => unknown> = {
		notificationsSnapshot: snapshot,
		// A link of our own balloons, pressed in the window.
		notificationLink: (id, index) => { const node = byId(id)?.message?.linkedText?.nodes?.[index as number]; if (typeof node !== 'object' || !node.href.startsWith(host.link)) return false; host.open(Number(node.href.slice(host.link.length))); return true; },
		notificationClearOne: id => { const item = Number.isSafeInteger(id) ? byId(id) : undefined; if (typeof item?.close !== 'function') return false; item.close(); return true; },
		notificationsClearAll: () => { const all = model(); if (!all) return false; for (const item of [...all.notifications]) if (typeof item.close === 'function') item.close(); return true; },
		notificationsMarkRead: () => { for (const item of listed()) { noticed.add(item); read.add(item); } update(); },
	};
	for (const [name, run] of Object.entries(commands)) drops.push(host.command(`rocketbrain.desktop.${name}`, run));
	const listening = model()?.onDidChangeNotification?.(update); if (listening) drops.push(listening);
	update();
	return { update, closeFirst: () => model()?.notifications[0]?.close(), dispose() { bell?.dispose(); for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN NOTIFICATION FEED
