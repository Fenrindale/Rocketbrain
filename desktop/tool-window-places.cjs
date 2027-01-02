'use strict';

// The two places that each side has for tool windows (desktop/workbench/rocketbrainToolWindowHalves.ts). Code OSS shows one view container at a
// side, so the window of the second place joins the container of the first one. Whoever opens, closes or asks for a container or a view, a
// command, a key or an extension, goes through this service, which asks where the window stands. The container asks whether its two windows
// stand beside each other (desktop/workbench/rocketbrainToolWindowSizes.ts). The service of the places themselves gets what it has saved back
// from the storage a moment later, and must not take it for the choice of another window when it has saved something else since. A window that is
// not docked is asked for first (desktop/workbench/rocketbrainToolWindowModes.ts).
const places = 'toolWindowPlaces()?.', apart = 'toolWindowModes()?.';
module.exports = { files: [{
  sourcePath: 'src/vs/workbench/services/views/browser/viewsService.ts',
  sourceSha256: 'cdeba8d07bddea5240bfa6a814d5ca148141547bdfe0bb876c8056f9bb28734f',
  edits: [
    ["import { IEditorService } from '../../editor/common/editorService.js';\n", "import { IEditorService } from '../../editor/common/editorService.js';\nimport { toolWindowPlaces } from '../../../browser/rocketbrainToolWindowHalves.js';\nimport { toolWindowModes } from '../../../browser/rocketbrainToolWindowModes.js';\n"],
    ['\tisViewContainerVisible(id: string): boolean {\n', `\tisViewContainerVisible(id: string): boolean {\n\t\tif (${apart}composite(id)) {\n\t\t\treturn true;\n\t\t}\n\n\t\tconst joined = ${places}joined(id);\n\t\tif (joined) {\n\t\t\treturn this.isViewContainerVisible(joined);\n\t\t}\n\n`],
    ['\tgetActiveViewPaneContainerWithId(viewContainerId: string): IViewPaneContainer | null {\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(viewContainerId);\n',
      `\tgetActiveViewPaneContainerWithId(viewContainerId: string): IViewPaneContainer | null {\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(${places}joined(viewContainerId) ?? viewContainerId);\n`],
    ['\tasync openViewContainer(id: string, focus?: boolean): Promise<IPaneComposite | null> {\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(id);\n\t\tif (viewContainer) {\n',
      `\tasync openViewContainer(id: string, focus?: boolean): Promise<IPaneComposite | null> {\n\t\tconst own = ${apart}opening('container', id);\n\t\tif (own) {\n\t\t\treturn await own(focus) as IPaneComposite | null;\n\t\t}\n\n\t\tconst place = ${places}opening('container', id);\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(id);\n\t\tif (viewContainer) {\n` +
      '\t\t\tif (place?.view) {\n\t\t\t\tawait this.showView(place.view, focus);\n\t\t\t\tplace.then?.();\n\t\t\t\tconst there = this.viewDescriptorService.getViewContainerByViewId(place.view);\n\t\t\t\tconst side = there && this.viewDescriptorService.getViewContainerLocation(there);\n' +
      '\t\t\t\treturn typeof side === \'number\' ? this.paneCompositeService.getActivePaneComposite(side) ?? null : null;\n\t\t\t}\n\n'],
    ['\t\t\t\tconst paneComposite = await this.paneCompositeService.openPaneComposite(id, viewContainerLocation, focus);\n\t\t\t\treturn paneComposite || null;\n',
      '\t\t\t\tconst paneComposite = await this.paneCompositeService.openPaneComposite(id, viewContainerLocation, focus);\n\t\t\t\tplace?.then?.();\n\t\t\t\treturn paneComposite || null;\n'],
    ['\tasync closeViewContainer(id: string): Promise<void> {\n', `\tasync closeViewContainer(id: string): Promise<void> {\n\t\tif (${apart}closing('container', id) || ${places}closing('container', id)) {\n\t\t\treturn;\n\t\t}\n\n`],
    ['\tasync openView<T extends IView>(id: string, focus?: boolean): Promise<T | null> {\n',
      `\tasync openView<T extends IView>(id: string, focus?: boolean): Promise<T | null> {\n\t\tconst own = ${apart}opening('view', id);\n\t\tif (own) {\n\t\t\treturn await own(focus) as T | null;\n\t\t}\n\n\t\tconst place = ${places}opening('view', id);\n\t\tconst view = await this.showView<T>(id, focus);\n\t\tplace?.then?.();\n\t\treturn view;\n\t}\n\n\tprivate async showView<T extends IView>(id: string, focus?: boolean): Promise<T | null> {\n`],
    ['\tcloseView(id: string): void {\n', `\tcloseView(id: string): void {\n\t\tif (${apart}closing('view', id) || ${places}closing('view', id)) {\n\t\t\treturn;\n\t\t}\n\n`],
    ['\tprivate getActiveViewPaneContainer(viewContainer: ViewContainer): IViewPaneContainer | null {\n', `\tprivate getActiveViewPaneContainer(viewContainer: ViewContainer): IViewPaneContainer | null {\n\t\tconst apart = ${apart}composite(viewContainer.id)?.getViewPaneContainer?.();\n\t\tif (apart) {\n\t\t\treturn apart as IViewPaneContainer;\n\t\t}\n\n`],
  ],
}, {
  sourcePath: 'src/vs/workbench/browser/parts/views/viewPaneContainer.ts',
  sourceSha256: '97ad25da199ae037b6195273333c52a66e505d1816daacd847e4bcd0d37f7ff5',
  edits: [
    ["import { ViewContainerMenuActions } from './viewMenuActions.js';\n", "import { ViewContainerMenuActions } from './viewMenuActions.js';\nimport { toolWindowPlaces } from '../../rocketbrainToolWindowHalves.js';\n"],
    ['\t\t\tcase ViewContainerLocation.AuxiliaryBar:\n\t\t\t\treturn Orientation.VERTICAL;\n', `\t\t\tcase ViewContainerLocation.AuxiliaryBar:\n\t\t\t\treturn ${places}beside?.(this.viewContainer.id) ? Orientation.HORIZONTAL : Orientation.VERTICAL;\n`],
  ],
}, {
  sourcePath: 'src/vs/workbench/services/views/browser/viewDescriptorService.ts',
  sourceSha256: 'e248058a5541428c47be8e029ddf0a70d659497f982848782d7cdd817d64a430',
  edits: [
    ['import { IWorkbenchEnvironmentService } from \'../../environment/common/environmentService.js\';\n', 'import { IWorkbenchEnvironmentService } from \'../../environment/common/environmentService.js\';\nimport { createOwnWrites } from \'../../../browser/rocketbrainToolWindowHalves.js\';\n'],
    ["\tprivate static readonly VIEWS_CUSTOMIZATIONS = 'views.customizations';\n", "\tprivate static readonly VIEWS_CUSTOMIZATIONS = 'views.customizations';\n\tprivate readonly ownWrites = createOwnWrites();\n"],
    ['\t\t\tthis.onDidViewCustomizationsStorageChange();\n\t\t}\n\t}\n',
      '\t\t\tif (this.ownWrites.isLate(this.getStoredViewCustomizationsValue())) {\n\t\t\t\tthis.setStoredViewCustomizationsValue(JSON.stringify(this.viewCustomizations));\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tthis.ownWrites.forget();\n' +
      '\t\t\tthis.onDidViewCustomizationsStorageChange();\n\t\t}\n\t}\n'],
    ['\t\tthis.storageService.store(ViewDescriptorService.VIEWS_CUSTOMIZATIONS, value, StorageScope.PROFILE, StorageTarget.USER);\n',
      '\t\tthis.ownWrites.wrote(value);\n\t\tthis.storageService.store(ViewDescriptorService.VIEWS_CUSTOMIZATIONS, value, StorageScope.PROFILE, StorageTarget.USER);\n'],
  ],
}] };
