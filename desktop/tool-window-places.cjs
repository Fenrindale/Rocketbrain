'use strict';

// The two places that each side has for tool windows (desktop/workbench/rocketbrainToolWindowHalves.ts). Code OSS shows one view container at a
// side, so the window of the second place joins the container of the first one. Whoever opens, closes or asks for a container or a view, a
// command, a key or an extension, goes through this service, which asks where the window stands.
const places = 'toolWindowPlaces()?.';
module.exports = { files: [{
  sourcePath: 'src/vs/workbench/services/views/browser/viewsService.ts',
  sourceSha256: 'cdeba8d07bddea5240bfa6a814d5ca148141547bdfe0bb876c8056f9bb28734f',
  edits: [
    ["import { IEditorService } from '../../editor/common/editorService.js';\n", "import { IEditorService } from '../../editor/common/editorService.js';\nimport { toolWindowPlaces } from '../../../browser/rocketbrainToolWindowHalves.js';\n"],
    ['\tisViewContainerVisible(id: string): boolean {\n', `\tisViewContainerVisible(id: string): boolean {\n\t\tconst joined = ${places}joined(id);\n\t\tif (joined) {\n\t\t\treturn this.isViewContainerVisible(joined);\n\t\t}\n\n`],
    ['\tgetActiveViewPaneContainerWithId(viewContainerId: string): IViewPaneContainer | null {\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(viewContainerId);\n',
      `\tgetActiveViewPaneContainerWithId(viewContainerId: string): IViewPaneContainer | null {\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(${places}joined(viewContainerId) ?? viewContainerId);\n`],
    ['\tasync openViewContainer(id: string, focus?: boolean): Promise<IPaneComposite | null> {\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(id);\n\t\tif (viewContainer) {\n',
      `\tasync openViewContainer(id: string, focus?: boolean): Promise<IPaneComposite | null> {\n\t\tconst place = ${places}opening('container', id);\n\t\tconst viewContainer = this.viewDescriptorService.getViewContainerById(id);\n\t\tif (viewContainer) {\n` +
      '\t\t\tif (place?.view) {\n\t\t\t\tawait this.showView(place.view, focus);\n\t\t\t\tplace.then?.();\n\t\t\t\tconst there = this.viewDescriptorService.getViewContainerByViewId(place.view);\n\t\t\t\tconst side = there && this.viewDescriptorService.getViewContainerLocation(there);\n' +
      '\t\t\t\treturn typeof side === \'number\' ? this.paneCompositeService.getActivePaneComposite(side) ?? null : null;\n\t\t\t}\n\n'],
    ['\t\t\t\tconst paneComposite = await this.paneCompositeService.openPaneComposite(id, viewContainerLocation, focus);\n\t\t\t\treturn paneComposite || null;\n',
      '\t\t\t\tconst paneComposite = await this.paneCompositeService.openPaneComposite(id, viewContainerLocation, focus);\n\t\t\t\tplace?.then?.();\n\t\t\t\treturn paneComposite || null;\n'],
    ['\tasync closeViewContainer(id: string): Promise<void> {\n', `\tasync closeViewContainer(id: string): Promise<void> {\n\t\tif (${places}closing('container', id)) {\n\t\t\treturn;\n\t\t}\n\n`],
    ['\tasync openView<T extends IView>(id: string, focus?: boolean): Promise<T | null> {\n',
      `\tasync openView<T extends IView>(id: string, focus?: boolean): Promise<T | null> {\n\t\tconst place = ${places}opening('view', id);\n\t\tconst view = await this.showView<T>(id, focus);\n\t\tplace?.then?.();\n\t\treturn view;\n\t}\n\n\tprivate async showView<T extends IView>(id: string, focus?: boolean): Promise<T | null> {\n`],
    ['\tcloseView(id: string): void {\n', `\tcloseView(id: string): void {\n\t\tif (${places}closing('view', id)) {\n\t\t\treturn;\n\t\t}\n\n`],
  ],
}] };
