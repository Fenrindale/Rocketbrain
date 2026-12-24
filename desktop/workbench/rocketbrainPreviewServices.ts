import type { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import { ServiceCollection } from '../../platform/instantiation/common/serviceCollection.js';
import { IEditorProgressService, emptyProgressRunner } from '../../platform/progress/common/progress.js';

// BEGIN ROCKETBRAIN PREVIEW SERVICES
// Code OSS gives this service to the editors in its editor area only. Without it a diff editor cannot be made, and an editor has no
// intentions, no Rename and no Go to Declaration.
const quietProgress = { _serviceBrand: undefined, show: () => emptyProgressRunner, showWhile: async (work: Promise<unknown>) => { await work; } };
/** The services to make an editor with that stands in a window of ours. They are disposed after the editor. */
export const previewServices = (services: IInstantiationService): IInstantiationService => services.createChild(new ServiceCollection([IEditorProgressService, quietProgress]));
// END ROCKETBRAIN PREVIEW SERVICES
