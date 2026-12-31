import { moveStructureFocus, showStructurePopup, structureCombo, structureField } from './rocketbrainStructureControls.js';
import type { StructureHost } from './rocketbrainStructureControls.js';

// BEGIN ROCKETBRAIN DOWNLOAD JDK
// Download JDK… of Setup SDK, Project Structure and New Project as IntelliJ IDEA 2026.3 shows it: a version, a vendor with its build, the folder and
// the size of the archive (docs/desktop-05660-download-jdk.md). src/java/jdk-catalog.js has the list.

export interface DownloadableJdk { readonly id: string; readonly vendor: string; readonly version: string; readonly size: number; readonly location: string }
export interface DownloadableVersion { readonly major: number; readonly isLts: boolean; readonly jdks: readonly DownloadableJdk[] }
export interface DownloadJdkChoice { readonly id: string; readonly folder: string }
export interface DownloadJdkRun { execute<T>(command: string, request?: unknown): Promise<T> }

export const jdkVersionName = (major: number): string => major === 8 ? '1.8' : String(major);
export const jdkArchiveSize = (bytes: number): string => `Archive size: ${(bytes / 1_000_000).toFixed(1)} MB`;
const upperDrive = (path: string): string => path.replace(/^[a-z]:/, drive => drive.toUpperCase());

/** Answers with the JDK and its folder, or with nothing after Cancel. */
export function showDownloadJdkDialog(host: StructureHost, actions: DownloadJdkRun): Promise<DownloadJdkChoice | undefined> {
	if (host.closeDialog) return Promise.resolve(undefined);
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null;
	const part = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => { const node = host.element(tag, className); if (text) node.textContent = text; return node; };
	const backdrop = part('div', 'rb-dialog-backdrop'), dialog = part('div', 'rb-dialog rb-download-jdk-dialog'), form = part('div', 'rb-download-jdk-form'), footer = part('div', 'rb-dialog-actions');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'Download JDK');
	const download = part('button', 'rb-dialog-button rb-dialog-primary', 'Download'), cancel = part('button', 'rb-dialog-button', 'Cancel'); download.type = cancel.type = 'button';
	footer.append(download, cancel); dialog.append(part('h2', 'rb-dialog-title', 'Download JDK'), form, footer); backdrop.append(dialog); host.root.append(backdrop);
	return new Promise(resolve => {
		let versions: readonly DownloadableVersion[] = [], version: DownloadableVersion | undefined, jdk: DownloadableJdk | undefined, folder = '', problem = '', isLoading = true, isChecking = false, finished = false;
		const finish = (choice?: DownloadJdkChoice) => {
			if (finished) return; finished = true;
			if (host.closeDialog === close) host.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.(); resolve(choice);
		};
		const close = () => finish(); host.closeDialog = close;
		const choose = (next: DownloadableJdk | undefined) => { jdk = next; folder = upperDrive(next?.location ?? ''); problem = ''; };
		// The vendor stays when another version has it as well.
		const choosePart = (next: DownloadableVersion | undefined) => { version = next; choose(next?.jdks.find(one => one.vendor === jdk?.vendor) ?? next?.jdks[0]); };
		const pick = async (label: string, rows: { id: string; label: string; detail?: string }[], selected: string | undefined, anchor: { x: number; y: number; width: number; above: number }, take: (id: string) => void) => {
			const id = await showStructurePopup(host, rows, anchor, { label, selected }); if (finished || id === undefined) return;
			take(id); draw(); form.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus();
		};
		const draw = () => {
			const wait = isLoading ? 'Loading…' : '', canChoose = !isLoading && versions.length > 0;
			const versionBox = structureCombo(host, 'Version', { text: version ? jdkVersionName(version.major) : wait }, canChoose ? anchor => void pick('Version', versions.map(one => ({ id: String(one.major), label: jdkVersionName(one.major) })), version && String(version.major), anchor, id => choosePart(versions.find(one => String(one.major) === id))) : undefined);
			const vendorBox = structureCombo(host, 'Vendor', { text: jdk?.vendor ?? wait, detail: jdk?.version }, canChoose ? anchor => void pick('Vendor', (version?.jdks ?? []).map(one => ({ id: one.id, label: one.vendor, detail: one.version })), jdk?.id, anchor, id => choose(version?.jdks.find(one => one.id === id))) : undefined);
			const place = structureField(host, 'Location', folder, { onInput: canChoose ? value => { folder = value; note(''); } : undefined, browse: canChoose ? () => void browse() : null });
			const size = part('div', 'rb-download-jdk-size', jdk ? jdkArchiveSize(jdk.size) : ''), told = part('div', 'rb-download-jdk-problem'); told.setAttribute('role', 'alert');
			const row = (caption: string, control: HTMLElement) => [part('div', 'rb-download-jdk-label', caption), control];
			form.replaceChildren(...row('Version:', versionBox), ...row('Vendor:', vendorBox), ...row('Location:', place.box), part('div', ''), size, part('div', ''), told); note(problem);
		};
		const note = (text: string) => {
			problem = text; const told = form.querySelector<HTMLElement>('.rb-download-jdk-problem'); if (!told) return;
			told.textContent = text; told.hidden = !text; download.disabled = !jdk || isChecking || !folder.trim();
			if (text && !isLoading && !versions.length) { const again = part('button', 'rb-download-jdk-again', 'Try again'); again.type = 'button'; again.addEventListener('click', () => void load()); told.append(' ', again); }
		};
		const load = async () => {
			isLoading = true; problem = ''; draw();
			try { versions = await actions.execute<DownloadableVersion[]>('rocketbrain.java.jdkDownload.list') ?? []; choosePart(versions[0]); }
			catch (error) { versions = []; problem = error instanceof Error ? error.message : String(error); }
			isLoading = false; if (finished) return; const active = document.activeElement; draw();
			// The original begins at the vendor. Whoever went on to Cancel meanwhile stays there.
			if (versions.length && (!active || active === cancel || !dialog.contains(active))) form.querySelector<HTMLElement>('[aria-label="Vendor"]')?.focus();
		};
		const browse = async () => {
			try { const chosen = await actions.execute<string | undefined>('rocketbrain.java.jdkDownload.browse', { folder }); if (finished) return; if (chosen) { folder = upperDrive(chosen); problem = ''; draw(); } form.querySelector<HTMLElement>('[aria-label="Location"]')?.focus(); }
			catch (error) { if (!finished) note(String((error as Error)?.message ?? error)); }
		};
		const accept = async () => {
			if (!jdk || download.disabled) return; const choice = { id: jdk.id, folder: folder.trim() }; isChecking = download.disabled = true; let why = '';
			try { why = await actions.execute<string>('rocketbrain.java.jdkDownload.check', { folder: choice.folder }) || ''; } catch (error) { why = String((error as Error)?.message ?? error); }
			isChecking = false; if (finished) return;
			if (why) { note(why); form.querySelector<HTMLElement>('[aria-label="Location"]')?.focus(); } else finish(choice);
		};
		download.addEventListener('click', () => void accept()); cancel.addEventListener('click', close);
		dialog.addEventListener('keydown', event => {
			const target = event.target as HTMLElement;
			if (event.key === 'Escape') close();
			// Enter is Download also on a combo box, as in the original.
			else if (event.key === 'Enter' && (target.tagName !== 'BUTTON' || target.getAttribute('role') === 'combobox')) void accept();
			else if (event.key === 'Tab') moveStructureFocus(dialog, event.shiftKey);
			else { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		cancel.focus(); void load();
	});
}
// END ROCKETBRAIN DOWNLOAD JDK
