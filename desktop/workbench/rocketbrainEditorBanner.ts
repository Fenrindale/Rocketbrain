// BEGIN ROCKETBRAIN EDITOR BANNER
// The banner IntelliJ IDEA 2026.3 shows above a Java file of a project without a JDK, "Project JDK is not defined"
// with Setup SDK at its right end, and what Setup SDK opens: a list of the JDKs found, Download JDK… and Add JDK from
// disk…, and the Download JDK dialog (research/captures/original-dialogs-20261211, idea-no-jdk-frame.png,
// idea-setup-sdk-popup.png, idea-download-jdk.png).

export interface EditorBannerHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}
export interface EditorBannerSpec { readonly state: 'jdk' | 'conflict'; readonly text: string; readonly link: string }
export interface SdkPopupJdk { readonly label: string; readonly path: string }
export type SdkPopupChoice = { readonly kind: 'jdk'; readonly path: string } | { readonly kind: 'download' } | { readonly kind: 'disk' };
export interface DownloadJdkInfo { readonly version: string; readonly vendor: string; readonly location: string }

// The Java extension publishes 'jdk' while no JDK is chosen or found.
export const javaSdkBannerKey = 'rocketbrain.java.sdkBanner';
export const editorBannerHeight = 32;

export function javaSdkBannerSpec(state: unknown): EditorBannerSpec | undefined {
	if (state === 'jdk') return { state, text: 'Project JDK is not defined', link: 'Setup SDK' };
	return undefined;
}

// The banner above a file that a Git merge left unmerged, in both modes (docs/desktop-03830-git-merge-state.md). The extension
// keeps the paths of those files, as the paths of their URIs in lower case.
export const gitConflictFilesKey = 'rocketbrain.git.conflictFiles';
export const gitConflictBanner: EditorBannerSpec = { state: 'conflict', text: 'File has unresolved merge conflicts', link: 'Resolve conflicts…' };
export function gitConflictBannerApplies(path: unknown, files: unknown): boolean {
	return typeof path === 'string' && Array.isArray(files) && files.includes(path.toLowerCase());
}

// The originals show it on Java files only, and only in an IntelliJ IDEA window.
export function javaSdkBannerApplies(path: unknown, mode: string): boolean {
	return mode === 'java' && typeof path === 'string' && /\.java$/i.test(path);
}

// What stands beside the text of an editor, the banner above it or the annotations at its left, takes the room from the editor: it is
// laid out that much smaller, so no line and no column hides under it. Both can be there at once.
interface EditorInsetTarget { getContainerDomNode(): HTMLElement; getLayoutInfo(): { readonly width: number; readonly height: number }; layout(dimension?: EditorInsetSize, postponeRendering?: boolean): void }
type EditorInsetSize = { width: number; height: number };
const editorInsets = new WeakMap<object, { top: number; left: number; outer?: EditorInsetSize; restore(): void }>();
export function setEditorInset(editor: object, side: 'top' | 'left', size: number): void {
	const target = editor as EditorInsetTarget, container = target.getContainerDomNode();
	let inset = editorInsets.get(editor);
	if (!inset) {
		if (!size) return;
		const ownLayout = Object.prototype.hasOwnProperty.call(target, 'layout'), original = target.layout, created = { top: 0, left: 0, outer: undefined as EditorInsetSize | undefined, restore: () => { } };
		const layout: EditorInsetTarget['layout'] = (dimension, postponeRendering) => {
			// Without a size the editor measures its container, which includes what stands beside it.
			const measured = dimension ?? (container.clientHeight > 0 ? { width: container.clientWidth, height: container.clientHeight } : undefined);
			if (measured) created.outer = { width: measured.width, height: measured.height };
			original.call(editor, measured && { width: Math.max(0, measured.width - created.left), height: Math.max(0, measured.height - created.top) }, postponeRendering);
		};
		target.layout = layout;
		created.restore = () => {
			if (target.layout !== layout) return;
			if (ownLayout) target.layout = original;
			else delete (target as { layout?: unknown }).layout;
		};
		const current = target.getLayoutInfo();
		if (current.height > 0) created.outer = { width: current.width, height: current.height };
		editorInsets.set(editor, inset = created);
	}
	if (inset[side] === size) return;
	inset[side] = size;
	container.style.setProperty(`--rb-editor-${side}`, `${size}px`);
	container.classList.toggle(`rb-editor-inset-${side}`, size > 0);
	if (!inset.top && !inset.left) { inset.restore(); editorInsets.delete(editor); }
	if (inset.outer) target.layout(inset.outer);
}

export function createEditorBanner(host: EditorBannerHost, spec: EditorBannerSpec, onLink: (link: HTMLButtonElement) => void): HTMLElement {
	const banner = host.element('div', 'rb-editor-banner');
	banner.setAttribute('role', 'status');
	banner.setAttribute('data-state', spec.state);
	const icon = host.element('span', 'codicon codicon-warning rb-editor-banner-icon');
	icon.setAttribute('aria-hidden', 'true');
	const text = host.element('span', 'rb-editor-banner-text');
	text.textContent = spec.text;
	const link = host.element('button', 'rb-editor-banner-link');
	link.type = 'button';
	link.textContent = spec.link;
	link.addEventListener('click', () => onLink(link));
	banner.append(icon, text, link);
	return banner;
}

export function sdkPopupRows(jdks: readonly SdkPopupJdk[]): { label: string; icon: string; separator: boolean; choice: SdkPopupChoice }[] {
	const found = jdks.filter(jdk => typeof jdk?.label === 'string' && typeof jdk.path === 'string').slice(0, 30)
		.map(jdk => ({ label: jdk.label.slice(0, 200), icon: 'folder-library', separator: false, choice: { kind: 'jdk', path: jdk.path } as SdkPopupChoice }));
	return [...found,
		{ label: 'Download JDK…', icon: 'cloud-download', separator: found.length > 0, choice: { kind: 'download' } },
		{ label: 'Add JDK from disk…', icon: 'folder-opened', separator: false, choice: { kind: 'disk' } }];
}

// The list opens under the banner, starting a little left of Setup SDK, with the first row selected.
export function showSdkPopup(host: EditorBannerHost, jdks: readonly SdkPopupJdk[], anchor: { x: number; y: number }): Promise<SdkPopupChoice | undefined> {
	const document = host.root.ownerDocument;
	const view = document.defaultView;
	const previous = document.activeElement as HTMLElement | null;
	const rows = sdkPopupRows(jdks);
	const popup = host.element('div', 'rb-sdk-popup');
	popup.setAttribute('role', 'listbox');
	popup.setAttribute('aria-label', 'Setup SDK');
	popup.tabIndex = 0;
	const items = rows.map((row, index) => {
		if (row.separator) {
			const line = host.element('div', 'rb-sdk-popup-separator');
			line.setAttribute('role', 'separator');
			popup.append(line);
		}
		const item = host.element('div', 'rb-sdk-popup-row');
		item.setAttribute('role', 'option');
		item.id = `rb-sdk-popup-row-${index}`;
		const icon = host.element('span', `codicon codicon-${row.icon}`);
		icon.setAttribute('aria-hidden', 'true');
		const label = host.element('span', 'rb-sdk-popup-label');
		label.textContent = row.label;
		item.append(icon, label);
		popup.append(item);
		return item;
	});
	host.root.append(popup);
	const width = view?.innerWidth ?? 1024, height = view?.innerHeight ?? 768;
	popup.style.left = `${Math.max(4, Math.min(anchor.x, width - 220))}px`;
	popup.style.top = `${Math.max(4, Math.min(anchor.y, height - 16 - rows.length * 26))}px`;
	let selected = 0;
	const select = (index: number) => {
		selected = Math.max(0, Math.min(items.length - 1, index));
		items.forEach((item, position) => item.setAttribute('aria-selected', String(position === selected)));
		popup.setAttribute('aria-activedescendant', items[selected].id);
	};
	select(0);
	return new Promise(resolve => {
		let finished = false;
		const finish = (choice?: SdkPopupChoice) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			popup.remove();
			if (!choice) previous?.focus?.();
			resolve(choice);
		};
		const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
		document.addEventListener('pointerdown', outside, true);
		items.forEach((item, index) => {
			item.addEventListener('mousemove', () => { if (selected !== index) select(index); });
			item.addEventListener('click', () => finish(rows[index].choice));
		});
		popup.addEventListener('keydown', event => {
			const move = event.key === 'ArrowDown' ? selected + 1 : event.key === 'ArrowUp' ? selected - 1
				: event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
			if (move !== undefined) select(move);
			else if (event.key === 'Enter') finish(rows[selected].choice);
			else if (event.key === 'Escape') finish();
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		popup.focus();
	});
}

// Version, Vendor and Location as the original dialog lays them out. Rocketbrain installs one JDK build, so the
// choices show it and stay fixed; Download starts the managed installation.
export function showDownloadJdkDialog(host: EditorBannerHost, info: DownloadJdkInfo): Promise<boolean> {
	if (host.closeDialog) return Promise.resolve(false);
	const document = host.root.ownerDocument;
	const previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-dialog-backdrop');
	const dialog = host.element('div', 'rb-dialog rb-download-jdk-dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-label', 'Download JDK');
	const heading = host.element('h2', 'rb-dialog-title');
	heading.textContent = 'Download JDK';
	const form = host.element('div', 'rb-download-jdk-form');
	const row = (caption: string, control: HTMLElement, ...extra: HTMLElement[]) => {
		const label = host.element('label', 'rb-download-jdk-label');
		label.textContent = caption;
		const field = host.element('div', 'rb-download-jdk-field');
		field.append(control, ...extra);
		form.append(label, field);
	};
	const select = (caption: string, value: string) => {
		const control = host.element('select', 'rb-dialog-input');
		control.setAttribute('aria-label', caption);
		const option = host.element('option', '');
		option.value = value; option.textContent = value;
		control.append(option);
		control.disabled = true;
		return control;
	};
	row('Version:', select('Version', String(info.version).slice(0, 40)));
	row('Vendor:', select('Vendor', String(info.vendor).slice(0, 80)));
	const location = host.element('input', 'rb-dialog-input');
	location.type = 'text'; location.readOnly = true;
	// Code OSS gives storage paths a lower-case drive letter; Windows and the originals write it in upper case.
	location.value = String(info.location).slice(0, 4096).replace(/^[a-z]:/, drive => drive.toUpperCase());
	location.setAttribute('aria-label', 'Location');
	const browse = host.element('button', 'rb-dialog-button rb-download-jdk-browse');
	browse.type = 'button'; browse.disabled = true; browse.setAttribute('aria-label', 'Browse…');
	browse.append(host.element('span', 'codicon codicon-folder'));
	row('Location:', location, browse);
	const footer = host.element('div', 'rb-dialog-actions');
	const download = host.element('button', 'rb-dialog-button rb-dialog-primary');
	download.type = 'button'; download.textContent = 'Download';
	const cancel = host.element('button', 'rb-dialog-button');
	cancel.type = 'button'; cancel.textContent = 'Cancel';
	footer.append(download, cancel);
	dialog.append(heading, form, footer);
	backdrop.append(dialog);
	host.root.append(backdrop);
	return new Promise(resolve => {
		let finished = false;
		const finish = (accepted: boolean) => {
			if (finished) return;
			finished = true;
			if (host.closeDialog === close) host.closeDialog = undefined;
			backdrop.remove();
			previous?.focus?.();
			resolve(accepted);
		};
		const close = () => finish(false);
		host.closeDialog = close;
		download.addEventListener('click', () => finish(true));
		cancel.addEventListener('click', () => finish(false));
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
			else if (event.key === 'Enter' && event.target !== cancel) { event.preventDefault(); event.stopPropagation(); finish(true); }
			else if (event.key === 'Tab') {
				event.preventDefault();
				(document.activeElement === download ? cancel : download).focus();
			}
		});
		download.focus();
	});
}
// END ROCKETBRAIN EDITOR BANNER
