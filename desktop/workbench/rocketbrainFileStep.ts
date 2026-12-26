import type { URI } from '../../base/common/uri.js';

// BEGIN ROCKETBRAIN FILE STEP
// What one step did to files, for the question before it is taken back: "Undo Deleting file Shape.java?" as in IntelliJ IDEA 2026.3. Code OSS
// calls every step of an extension "Workspace Edit". The words for moved and new files are our own in the same form.
interface FileStepPart { readonly oldResource?: URI; readonly newResource?: URI; readonly options?: { readonly folder?: boolean } }
const fileStepName = (uri: URI): string => uri.path.replace(/\/+$/u, '').split('/').at(-1) ?? '';
const fileStepFolder = (uri: URI): string => uri.path.replace(/\/+$/u, '').split('/').slice(0, -1).join('/');
export function fileStepLabel(edits: readonly object[]): string {
	const parts = (edits as readonly FileStepPart[]).filter(edit => edit.oldResource || edit.newResource);
	const gone = parts.filter(edit => !edit.newResource), moved = parts.filter(edit => edit.oldResource && edit.newResource);
	// A step that moves files may also make their new folder, and one that deletes says so first.
	const shown = gone.length ? gone : moved.length ? moved : parts, first = shown[0];
	if (!first) return '';
	const word = shown.every(edit => edit.options?.folder) ? 'directory' : 'file', name = fileStepName((first.oldResource ?? first.newResource)!);
	const what = shown.length > 1 ? `${shown.length} ${word === 'file' ? 'files' : 'directories'}` : `${word} ${name}`;
	if (gone.length) return `Deleting ${what}`;
	if (!moved.length) return `Creating ${what}`;
	const renamed = shown.length === 1 && fileStepFolder(first.oldResource!) === fileStepFolder(first.newResource!);
	return renamed ? `Renaming ${what} to ${fileStepName(first.newResource!)}` : `Moving ${what}`;
}
// END ROCKETBRAIN FILE STEP
