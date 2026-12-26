import { RedoCommand, UndoCommand } from '../../editor/browser/editorExtensions.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IUndoRedoService } from '../../platform/undoRedo/common/undoRedo.js';
import { UNDO_REDO_SOURCE } from '../contrib/files/browser/explorerService.js';
import { IViewsService } from '../services/views/common/viewsService.js';

// BEGIN ROCKETBRAIN TREE UNDO
// Ctrl+Z and Ctrl+Shift+Z in the Project tree and in the Files tree. Code OSS asks its own Explorer only, which Rocketbrain does not show, and
// then takes back what was typed in the editor beside. In the originals a tree takes back what was done to files, and nothing where there is no such step.
const undoableTrees = ['rocketbrain.project', 'rocketbrain.dbFiles'];
const treeStep = (kind: 'undo' | 'redo') => (accessor: ServicesAccessor): boolean => {
	if (!undoableTrees.includes(accessor.get(IViewsService).getFocusedView()?.id ?? '')) return false;
	const steps = accessor.get(IUndoRedoService);
	if (kind === 'undo' ? steps.canUndo(UNDO_REDO_SOURCE) : steps.canRedo(UNDO_REDO_SOURCE)) void steps[kind](UNDO_REDO_SOURCE);
	return true;
};
// END ROCKETBRAIN TREE UNDO

// After the fields that text is typed in (1000 and more), before the Explorer (110) and the editor of the last focus (0).
UndoCommand.addImplementation(120, 'rocketbrain-tree', treeStep('undo'));
RedoCommand.addImplementation(120, 'rocketbrain-tree', treeStep('redo'));
