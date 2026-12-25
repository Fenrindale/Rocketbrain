import { URI } from '../../base/common/uri.js';
import type { IEditorService } from '../services/editor/common/editorService.js';
import type { ITextFileService, ITextFileEditorModel } from '../services/textfile/common/textfiles.js';
import type { IFileService, IFileStatWithMetadata } from '../../platform/files/common/files.js';
import type { IHostService } from '../services/host/browser/host.js';

// BEGIN ROCKETBRAIN FILE CONFLICT
/** What desktop/disk-news.cjs adds to the model of a file, and what Code OSS goes by there when it writes. */
type RocketbrainWrittenModel = ITextFileEditorModel & { beforeWrite?: (isForced: boolean) => Promise<boolean>; lastResolvedFileStat?: IFileStatWithMetadata };
type RocketbrainKnownText = { text: string; encoding: string | undefined };

export class RocketbrainFileConflictController {
	private readonly subscriptions: { dispose(): void }[] = [];
	// What the disk held when the editor and the file were last the same, and how it was read.
	private readonly fileConflictBaselines = new Map<string, RocketbrainKnownText>();
	// What the save that is running writes. Who types on has another text in the editor by the time it is done.
	private readonly fileConflictWrites = new Map<string, RocketbrainKnownText>();
	// The files that are being read, each with the look that has to follow because the disk told of it again.
	private readonly fileConflictChecking = new Map<string, (() => Promise<void>) | undefined>();
	private readonly fileConflictPending = new Map<string, { model: ITextFileEditorModel; disk?: string; encoding?: string;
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
			if (model.resource.scheme !== 'file') return;
			(model as RocketbrainWrittenModel).beforeWrite = (isForced: boolean) => this.mayWrite(model, isForced);
			const key = model.resource.toString(), wasKnown = this.fileConflictBaselines.delete(key); if (!model.isResolved() || this.isTooLarge(model)) return;
			if (!model.isDirty()) this.fileConflictBaselines.set(key, this.textOf(model));
			// A file with unsaved text was put in the place of this one. What the disk holds now is of nobody else.
			else if (wasKnown) void this.checkFileCacheConflict(model, true, true);
		};
		for (const model of files.models) remember(model);
		this.subscriptions.push(files.onDidResolve(({ model }) => remember(model)));
		this.subscriptions.push(files.onDidSave(({ model }) => {
			const key = model.resource.toString(), written = this.fileConflictWrites.get(key);
			this.fileConflictWrites.delete(key);
			if (written) void this.reviewSave(model, written);
		}));
		this.subscriptions.push(files.onDidRemove(resource => {
			this.fileConflictBaselines.delete(resource.toString());
			this.fileConflictWrites.delete(resource.toString());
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
			this.fileConflictWrites.clear();
			this.fileConflictPending.clear();
		} });
	}

	private textOf(model: ITextFileEditorModel): RocketbrainKnownText {
		return { text: model.textEditorModel?.getValue() ?? '', encoding: model.getEncoding() };
	}

	/** Code OSS gives no text that is this large, only the pieces to write. */
	private isTooLarge(model: ITextFileEditorModel): boolean {
		return model.textEditorModel?.isTooLargeForHeapOperation() === true;
	}

	private async saveIsOver(model: ITextFileEditorModel): Promise<void> {
		while (model.hasState(2 /* TextFileEditorModelState.PENDING_SAVE */)) {
			await model.joinState(2 /* TextFileEditorModelState.PENDING_SAVE */).catch(() => { /* It tells of its error itself. */ });
		}
	}

	/** Whether the file still holds the text, as far as it can. */
	private async isOnDisk(resource: URI, read: string, known: RocketbrainKnownText): Promise<boolean> {
		// A mark at the start is no part of the text in the editor, also when the file has two of them.
		const [disk, own] = [read, known.text].map(text => text.replace(/^\uFEFF+/u, '')); if (disk === own) return true;
		// The editor gives all lines of a file the same end.
		const isMixed = /\r(?!\n)/u.test(disk) || /\r\n/u.test(disk) && /(?:^|[^\r])\n/u.test(disk), lines = (text: string) => text.replace(/\r\n?/gu, '\n');
		if (isMixed && lines(disk) === lines(own)) return true;
		// A character that the encoding lacks is written as another one.
		const [there, written] = await Promise.all([disk, own].map(text => this.textFiles.getEncodedReadable(resource, text, { encoding: known.encoding })));
		if (!('read' in there)) return !('read' in written) && there.equals(written);
		if (!('read' in written)) return false;
		for (;;) {
			const part = there.read(), other = written.read();
			if (!part || !other) return part === other;
			if (!part.equals(other)) return false;
		}
	}

	/**
	 * Code OSS asks this right before it writes a file. A text of another program stays there until somebody has chosen in File Cache Conflict.
	 * Without unsaved changes there is nothing to choose, and the tab takes the text of the file.
	 */
	private async mayWrite(model: RocketbrainWrittenModel, isForced: boolean): Promise<boolean> {
		if (this.disposed) return true;
		const resource = model.resource, key = resource.toString();
		// The time and the size of such a file are looked at when it is written.
		if (this.isTooLarge(model)) { this.fileConflictBaselines.delete(key); return true; }
		if (!isForced) {
			if (this.fileConflictPending.has(key)) return false;
			// A file that is gone is made again, and one that can't be read tells of it when it is written.
			const baseline = this.fileConflictBaselines.get(key), encoding = baseline ? baseline.encoding : model.getEncoding();
			const content = await this.textFiles.read(resource, { encoding }).catch(() => undefined);
			// Of a text that was restored after a restart only the time of its file is known.
			const known = model.lastResolvedFileStat, isOther = content && (baseline ? !await this.isOnDisk(resource, content.value, baseline) : content.mtime > (known?.mtime ?? Infinity));
			if (isOther && content.value !== this.textOf(model).text) {
				if (model.isDirty()) this.askForVersion(model, { disk: content.value, encoding, mtime: content.mtime, etag: content.etag });
				else void this.loadFromDisk(model);
				return false;
			}
			// This is the file that has been looked at. The write compares its time once more, in case it is another one by then.
			if (content && known) model.lastResolvedFileStat = { ...known, mtime: content.mtime, etag: content.etag, size: content.size };
		}
		// Nothing is typed between this and the write.
		this.fileConflictWrites.set(key, this.textOf(model));
		return true;
	}

	/** Another program may have written while the save was running. Code OSS takes the time of that text for the one of its own. */
	private async reviewSave(model: ITextFileEditorModel, written: RocketbrainKnownText): Promise<void> {
		const resource = model.resource, key = resource.toString();
		this.fileConflictBaselines.set(key, written);
		await this.saveIsOver(model);
		const content = await this.textFiles.read(resource, { encoding: written.encoding }).catch(() => undefined);
		const isWritten = content && await this.isOnDisk(resource, content.value, written);
		// The next save has a look of its own, and news tells of a file that is gone.
		if (!content || this.disposed || this.fileConflictBaselines.get(key) !== written || model.hasState(2 /* TextFileEditorModelState.PENDING_SAVE */)) return;
		if (!isWritten) await (model.isDirty() ? this.checkFileCacheConflict(model, true) : this.loadFromDisk(model));
	}

	private async loadFromDisk(model: ITextFileEditorModel): Promise<void> {
		await this.saveIsOver(model);
		if (this.disposed) return;
		await model.resolve({ forceReadFromFile: true }).catch(() => { /* The tab shows what became of the file. */ });
		// Somebody has typed before the text was there.
		if (model.isDirty()) await this.checkFileCacheConflict(model, true);
	}

	private askForVersion(model: ITextFileEditorModel, found: { disk?: string; encoding?: string; mtime?: number; etag?: string; unavailable?: 'missing' | 'error' }): void {
		if (!model.isResolved() || this.fileConflictPending.has(model.resource.toString())) return;
		this.fileConflictPending.set(model.resource.toString(), { model, ...found, bufferVersion: model.textEditorModel.getVersionId() });
		this.showNextFileCacheConflict();
	}

	private async checkFileCacheConflict(model: ITextFileEditorModel, observedChange: boolean, isNew = false): Promise<void> {
		if (this.disposed || model.resource.scheme !== 'file' || !model.isDirty() || this.isTooLarge(model)) return;
		const resource = model.resource;
		const key = resource.toString();
		if (this.fileConflictPending.has(key)) return;
		if (this.fileConflictChecking.has(key)) {
			if (observedChange) this.fileConflictChecking.set(key, () => this.checkFileCacheConflict(model, true, isNew));
			return;
		}
		if (!observedChange && !this.fileConflictBaselines.has(key)) return;
		this.fileConflictChecking.set(key, undefined);
		try {
			// The disk tells of a save before the save itself is done. What it wrote is no change of somebody else.
			await this.saveIsOver(model);
			if (this.disposed || !model.isDirty()) return;
			const baseline = this.fileConflictBaselines.get(key), encoding = baseline ? baseline.encoding : model.getEncoding();
			let disk: string | undefined;
			let mtime: number | undefined;
			let etag: string | undefined;
			let unavailable: 'missing' | 'error' | undefined;
			try {
				const content = await this.textFiles.read(resource, { encoding });
				disk = content.value; mtime = content.mtime; etag = content.etag;
			} catch {
				unavailable = await this.fileService.exists(resource).then(
					(exists): 'missing' | 'error' => exists ? 'error' : 'missing', (): 'error' => 'error');
			}
			const isKnown = disk !== undefined && baseline !== undefined && await this.isOnDisk(resource, disk, baseline);
			if (this.disposed || !model.isDirty()) return;
			// Read before or during a save: that one has a look of its own.
			if (model.hasState(2 /* TextFileEditorModelState.PENDING_SAVE */) || this.fileConflictBaselines.get(key) !== baseline) return;
			if (disk !== undefined && isNew) { this.fileConflictBaselines.set(key, { text: disk, encoding }); return; }
			if (isKnown) return;
			// Another program wrote what the editor has. What is typed from here on is a change of that.
			if (disk !== undefined && disk === model.textEditorModel.getValue()) { this.fileConflictBaselines.set(key, { text: disk, encoding }); return; }
			if (unavailable === 'error' && !observedChange) return;
			this.askForVersion(model, { disk, encoding, mtime, etag, unavailable });
		} finally {
			const next = this.fileConflictChecking.get(key);
			this.fileConflictChecking.delete(key);
			if (next) void next();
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
				try { latest = await this.textFiles.read(model.resource, { encoding: conflict.encoding }); } catch { /* Check whether it is still missing below. */ }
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
					await this.textFiles.write(model.resource, snapshot, { encoding: model.getEncoding(), ...(latest && { mtime: latest.mtime, etag: latest.etag }) });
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
