import { URI } from '../../base/common/uri.js';
import type { IEditorService } from '../services/editor/common/editorService.js';
import type { ITextFileService, ITextFileEditorModel } from '../services/textfile/common/textfiles.js';
import type { IFileService } from '../../platform/files/common/files.js';
import type { IHostService } from '../services/host/browser/host.js';

// BEGIN ROCKETBRAIN FILE CONFLICT
export class RocketbrainFileConflictController {
	private readonly subscriptions: { dispose(): void }[] = [];
	// What the disk held when the editor and the file were last the same: the text, or the etag of a save during which typing went on.
	private readonly fileConflictBaselines = new Map<string, { text?: string; etag?: string }>();
	private readonly fileConflictChecking = new Set<string>();
	private readonly fileConflictPending = new Map<string, { model: ITextFileEditorModel; disk?: string;
		mtime?: number; etag?: string; bufferVersion: number; unavailable?: 'missing' | 'error' }>();
	private closeFileConflictDialog: (() => void) | undefined;
	private activeFileConflictKey: string | undefined;
	private disposed = false;

	constructor(private readonly root: HTMLElement, private readonly editors: IEditorService,
		private readonly textFiles: ITextFileService, private readonly fileService: IFileService,
		private readonly hostService: IHostService) {
		this.installFileCacheConflictReview();
	}

	private element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
		const element = this.root.ownerDocument.createElement(tag);
		element.className = className;
		return element;
	}

	private installFileCacheConflictReview(): void {
		const files = this.textFiles.files;
		const remember = (model: ITextFileEditorModel) => {
			if (model.resource.scheme === 'file' && model.isResolved() && !model.isDirty()) {
				this.fileConflictBaselines.set(model.resource.toString(), { text: model.textEditorModel.getValue() });
			}
		};
		// Who types on while a save is written has unsaved changes again before it is done. The text of the save is not known then, its etag is.
		const rememberSave = (model: ITextFileEditorModel, etag: string) => {
			if (model.resource.scheme === 'file' && model.isDirty()) this.fileConflictBaselines.set(model.resource.toString(), { etag });
			else remember(model);
		};
		for (const model of files.models) remember(model);
		this.subscriptions.push(files.onDidResolve(({ model }) => remember(model)));
		this.subscriptions.push(files.onDidChangeDirty(model => remember(model)));
		this.subscriptions.push(files.onDidSave(({ model, stat }) => rememberSave(model, stat.etag)));
		this.subscriptions.push(files.onDidRevert(model => remember(model)));
		this.subscriptions.push(files.onDidRemove(resource => {
			this.fileConflictBaselines.delete(resource.toString());
			this.fileConflictPending.delete(resource.toString());
			if (this.activeFileConflictKey === resource.toString()) this.closeFileConflictDialog?.();
		}));
		this.subscriptions.push(this.fileService.onDidFilesChange(changes => {
			for (const model of files.models) {
				if (model.resource.scheme === 'file' && model.isDirty() && changes.contains(model.resource)) {
					// A file with unsaved changes that gets another name is new in its place. Nobody else changed it.
					const isNew = !this.fileConflictBaselines.has(model.resource.toString()) && changes.contains(model.resource, 1 /* FileChangeType.ADDED */);
					void this.checkFileCacheConflict(model, true, isNew);
				}
			}
		}));
		this.subscriptions.push(files.onDidSaveError(model => void this.checkFileCacheConflict(model, true)));
		this.subscriptions.push(this.hostService.onDidChangeFocus(focused => {
			if (focused) for (const model of files.models) void this.checkFileCacheConflict(model, false);
		}));
		this.subscriptions.push(this.editors.onDidActiveEditorChange(() => {
			const resource = this.editors.activeEditor?.resource;
			if (resource) {
				const model = files.get(resource);
				if (model) void this.checkFileCacheConflict(model, false);
			}
		}));
		this.subscriptions.push({ dispose: () => {
			this.closeFileConflictDialog?.();
			this.fileConflictBaselines.clear();
			this.fileConflictPending.clear();
		} });
	}

	private async checkFileCacheConflict(model: ITextFileEditorModel, observedChange: boolean, isNew = false): Promise<void> {
		if (this.disposed || model.resource.scheme !== 'file' || !model.isDirty()) return;
		const resource = model.resource;
		const key = resource.toString();
		if (this.fileConflictChecking.has(key) || this.fileConflictPending.has(key)) return;
		if (!observedChange && !this.fileConflictBaselines.has(key)) return;
		this.fileConflictChecking.add(key);
		try {
			// The disk tells of a save before the save itself is done. What it wrote is no change of somebody else.
			while (model.hasState(2 /* TextFileEditorModelState.PENDING_SAVE */)) {
				await model.joinState(2 /* TextFileEditorModelState.PENDING_SAVE */).catch(() => { /* It tells of its error itself. */ });
			}
			if (this.disposed || !model.isDirty()) return;
			const bufferVersion = model.textEditorModel.getVersionId(), baseline = this.fileConflictBaselines.get(key);
			let disk: string | undefined;
			let mtime: number | undefined;
			let etag: string | undefined;
			let unavailable: 'missing' | 'error' | undefined;
			try {
				const content = await this.textFiles.read(resource);
				disk = content.value; mtime = content.mtime; etag = content.etag;
			} catch {
				unavailable = await this.fileService.exists(resource).then(
					(exists): 'missing' | 'error' => exists ? 'error' : 'missing', (): 'error' => 'error');
			}
			if (this.disposed || !model.isDirty() || model.textEditorModel.getVersionId() !== bufferVersion) return;
			// Read before or during a save: its own event brings the next look.
			if (model.hasState(2 /* TextFileEditorModelState.PENDING_SAVE */) || this.fileConflictBaselines.get(key) !== baseline) return;
			if (disk !== undefined && (isNew || etag && etag === baseline?.etag)) { this.fileConflictBaselines.set(key, { text: disk }); return; }
			if (!unavailable && (disk === baseline?.text || disk === model.textEditorModel.getValue())) return;
			if (unavailable === 'error' && !observedChange) return;
			this.fileConflictPending.set(key, { model, disk, mtime, etag, bufferVersion, unavailable });
			this.showNextFileCacheConflict();
		} finally {
			this.fileConflictChecking.delete(key);
		}
	}

	private showNextFileCacheConflict(): void {
		if (this.disposed || this.closeFileConflictDialog) return;
		const first = this.fileConflictPending.entries().next().value;
		if (!first) return;
		const [key, conflict] = first;
		const { model } = conflict;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-dialog-backdrop rb-file-cache-conflict-backdrop');
		const dialog = this.element('div', 'rb-dialog rb-file-cache-conflict-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'File Cache Conflict');
		const title = this.element('h2', 'rb-dialog-title'); title.textContent = 'File Cache Conflict';
		const path = this.element('p', 'rb-file-cache-conflict-path'); path.textContent = model.resource.fsPath || model.resource.path;
		const description = this.element('p', 'rb-dialog-description');
		description.textContent = conflict.unavailable === 'missing' ?
			'The file is no longer available on disk. Your unsaved editor changes are still in memory.' :
			conflict.unavailable === 'error' ?
			'The disk version could not be read. Your unsaved editor changes are still in memory.' :
			'The file changed outside Rocketbrain while you had unsaved changes. Choose which version to use, or compare them.';
		const status = this.element('p', 'rb-file-cache-conflict-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-dialog-actions');
		const button = (label: string, primary = false) => {
			const item = this.element('button', primary ? 'rb-dialog-button rb-dialog-primary' : 'rb-dialog-button');
			item.type = 'button'; item.textContent = label; actions.append(item); return item;
		};
		const load = button('Load FS Changes');
		const keep = button('Keep Memory Changes', true);
		const diff = button('Show Difference');
		const cancel = button('Cancel');
		load.disabled = !!conflict.unavailable;
		diff.disabled = !!conflict.unavailable;
		keep.disabled = conflict.unavailable === 'error';
		dialog.append(title, path, description, status, actions); backdrop.append(dialog); this.root.append(backdrop);
		const finish = () => {
			if (this.closeFileConflictDialog !== finish) return;
			this.closeFileConflictDialog = undefined;
			this.activeFileConflictKey = undefined;
			this.fileConflictPending.delete(key);
			backdrop.remove(); previous?.focus?.();
			Promise.resolve().then(() => this.showNextFileCacheConflict());
		};
		this.closeFileConflictDialog = finish;
		this.activeFileConflictKey = key;
		const setBusy = (busy: boolean) => { for (const item of [load, keep, diff, cancel]) item.disabled = busy ||
			((item === load || item === diff) && !!conflict.unavailable) ||
			(item === keep && conflict.unavailable === 'error'); };
		const act = async (choice: 'load' | 'keep' | 'diff') => {
			if (this.closeFileConflictDialog !== finish) return;
			setBusy(true); status.textContent = '';
			try {
				if (!model.isDirty() || model.textEditorModel.getVersionId() !== conflict.bufferVersion) {
					throw new Error('The editor changed while this dialog was open. Close and review the latest versions.');
				}
				let latest: { value: string; mtime: number; etag: string } | undefined;
				try { latest = await this.textFiles.read(model.resource); } catch { /* Check whether it is still missing below. */ }
				if (!latest && (conflict.unavailable !== 'missing' || await this.fileService.exists(model.resource))) {
					throw new Error('The disk version could not be verified. Your editor changes remain in memory.');
				}
				if (latest?.value !== conflict.disk || latest?.mtime !== conflict.mtime || latest?.etag !== conflict.etag) {
					throw new Error('The disk version changed again. Close and reopen this dialog to review it.');
				}
				if (choice === 'load') {
					if (!latest) throw new Error('The disk version is unavailable.');
					await model.revert({ force: true });
				} else if (choice === 'keep') {
					const snapshot = model.createSnapshot();
					await this.textFiles.write(model.resource, snapshot, latest ? { mtime: latest.mtime, etag: latest.etag } : undefined);
					if (model.isDirty() && model.textEditorModel.getVersionId() === conflict.bufferVersion) {
						await model.revert({ force: true });
					}
				} else {
					if (!latest) throw new Error('The disk version is unavailable.');
					const resource = model.resource;
					const original = URI.from({ scheme: 'conflictResolution', authority: resource.authority,
						path: resource.path, query: JSON.stringify({ scheme: resource.scheme, query: resource.query }) });
					await this.editors.openEditor({ original: { resource: original }, modified: { resource },
						label: `${resource.path.split('/').pop()} (in file) ↔ (in memory)`, options: { pinned: true } });
				}
				finish();
			} catch (error) {
				status.textContent = error instanceof Error ? error.message : String(error);
				setBusy(false);
			}
		};
		load.addEventListener('click', () => void act('load'));
		keep.addEventListener('click', () => void act('keep'));
		diff.addEventListener('click', () => void act('diff'));
		cancel.addEventListener('click', finish);
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); }
			else if (event.key === 'Tab') {
				const available = [load, keep, diff, cancel].filter(item => !item.disabled);
				if (event.shiftKey && document.activeElement === available[0]) {
					event.preventDefault(); available.at(-1)?.focus();
				} else if (!event.shiftKey && document.activeElement === available.at(-1)) {
					event.preventDefault(); available[0]?.focus();
				}
			}
		});
		cancel.focus();
	}

	dispose(): void {
		this.disposed = true;
		for (const subscription of this.subscriptions.splice(0)) subscription.dispose();
	}
}
// END ROCKETBRAIN FILE CONFLICT
