'use strict';

const { createHash } = require('node:crypto');
const processPath = 'src/vs/workbench/contrib/terminal/browser/terminalProcessManager.ts';
const sha256 = '43ec5fe4150129bb190830238133b8931e2b2d018862d12d3dae48bad9a8ab13';
const imports = `import { ISecretStorageService } from '../../../../platform/secrets/common/secrets.js';
import { IWorkspaceTrustManagementService } from '../../../../platform/workspace/common/workspaceTrust.js';
import { TerminalLocation } from '../../../../platform/terminal/common/terminal.js';
import { mergeTerminalVariables, readTerminalVariables, terminalProject } from '../../../browser/rocketbrainTerminalEnvironment.js';
`;
// Use only the local panel launch path. Keep secret values out of the shell
// configuration, environment change reports and serialized terminal sessions.
const launch = `const localPanel = () => !this._isDisposed && isWindows && !this.remoteAuthority &&
			this._terminalService.getInstanceFromId(this._instanceId)?.target === TerminalLocation.Panel &&
			shellLaunchConfig.type !== 'Task' && !shellLaunchConfig.isFeatureTerminal && !shellLaunchConfig.isExtensionOwnedTerminal &&
			!shellLaunchConfig.extHostTerminalId && !shellLaunchConfig.hideFromUser && !shellLaunchConfig.customPtyImplementation &&
			!shellLaunchConfig.strictEnv && !shellLaunchConfig.attachPersistentProcess && !shellLaunchConfig.reconnectionProperties;
		const project = () => localPanel() ? this._instantiationService.invokeFunction(accessor =>
			terminalProject(this._workspaceContextService.getWorkspace(), accessor.get(IWorkspaceTrustManagementService).isWorkspaceTrusted())) : undefined;
		const owner = project();
		const variables = owner && await readTerminalVariables(this._instantiationService.invokeFunction(accessor => accessor.get(ISecretStorageService)), owner, project);
		const custom = variables && (!variables.saved.include || variables.saved.rows.length > 0);
		const resolved = await this._resolveEnvironment(backend, variableResolver, shellLaunchConfig, variables?.saved.include);
		variables?.check();
		const env = variables && custom ? mergeTerminalVariables(resolved, variables.saved) : resolved;`;

function patchTerminalEnvironment(input) {
  let source = input.replaceAll('\r\n', '\n');
  if (createHash('sha256').update(source).digest('hex') !== sha256) throw new Error(`Unexpected original ${processPath}`);
  const replace = (needle, replacement) => {
    if (source.split(needle).length !== 2) throw new Error(`Unexpected terminal environment anchor in ${processPath}`);
    source = source.replace(needle, () => replacement);
  };
  const at = 'import { IProcessEnvironment, isMacintosh, isWindows, OperatingSystem, OS }';
  replace(at, imports + at);
  replace('shellLaunchConfig: IShellLaunchConfig): Promise<IProcessEnvironment> {',
    'shellLaunchConfig: IShellLaunchConfig, includeParent = true): Promise<IProcessEnvironment> {');
  replace('if (shellLaunchConfig.useShellEnvironment) {', 'if (!includeParent) {\n\t\t\tbaseEnv = {};\n\t\t} else if (shellLaunchConfig.useShellEnvironment) {');
  const resolve = 'const env = await this._resolveEnvironment(backend, variableResolver, shellLaunchConfig);';
  replace(`\n\t\t${resolve}\n\n\t\tconst options: ITerminalProcessOptions`, `\n\t\t${launch}\n\n\t\tconst options: ITerminalProcessOptions`);
  replace('env, options, shouldPersist);', 'env, options, shouldPersist && !custom);');
  return source;
}
module.exports = { processPath, patchTerminalEnvironment };
