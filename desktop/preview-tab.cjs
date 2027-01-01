'use strict';

// The preview tab of IntelliJ IDEA and DataGrip: only what a single click opens goes there, whatever Enable preview tab of the Editor Tabs page
// says about Go to File and the like (docs/desktop-05910-problems-preview.md). Code OSS would open everything there while the setting is on, and
// nothing while it is off. An editor asks for the tab by the option rocketbrainPreview. A tab that is the preview stays so when it is chosen,
// until it is opened by a double-click, edited or kept.
const sourcePath = 'src/vs/workbench/browser/parts/editor/editorGroupView.ts';

const before = "\t\t\t|| (!this.groupsView.partOptions.enablePreview && !options?.transient)\n";
const after = "\t\t\t|| (!options?.transient && !(options as { rocketbrainPreview?: boolean } | undefined)?.rocketbrainPreview && (options?.pinned === true || !this.model.contains(editor) || this.model.isPinned(editor)))\n";

function patchPreviewTab(source) {
  const text = source.replaceAll('\r\n', '\n');
  if (text.split(before).length !== 2) throw new Error('The place where an editor group keeps a tab is missing or repeated.');
  return text.replace(before, () => after);
}

module.exports = { sourcePath, before, after, patchPreviewTab };
