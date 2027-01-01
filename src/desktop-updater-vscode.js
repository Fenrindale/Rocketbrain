'use strict';

const { execFile, spawn } = require('node:child_process');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { makeUpdater, parseVersion, compareVersions, verifyFile } = require('./desktop-updater');

const runFile = promisify(execFile);
const checkCommand = 'rocketbrain.desktop.checkForUpdates';
const nextCheckKey = 'rocketbrain.desktop.nextUpdateCheckAt.v1';
const autoCheckSetting = 'rocketbrain.desktop.autoCheckUpdates';
const channelSetting = 'rocketbrain.desktop.updateChannel';
const normalCheckInterval = 24 * 60 * 60 * 1000;
const failedCheckInterval = 6 * 60 * 60 * 1000;
const startupCheckDelay = 15 * 1000;

async function installedDesktop(context, vscode) {
  if (process.platform !== 'win32' || process.arch !== 'x64' || vscode.env.remoteName || !vscode.env.appRoot) return;
  const storage = context.globalStorageUri?.scheme === 'file' ? context.globalStorageUri.fsPath : context.globalStoragePath;
  if (typeof storage !== 'string' || !path.isAbsolute(storage)) return;
  try {
    const root = await fsp.realpath(vscode.env.appRoot);
    const resources = path.dirname(root);
    if (path.basename(root).toLowerCase() !== 'app' || path.basename(resources).toLowerCase() !== 'resources') return;
    const directory = path.dirname(resources);
    const manifest = JSON.parse(await fsp.readFile(path.join(root, 'product.json'), 'utf8'));
    const desktop = manifest.rocketbrainDesktop;
    if (manifest.applicationName !== 'rocketbrain-desktop' || manifest.target !== 'user' ||
        manifest.win32MutexName !== 'rocketbrain-desktop' || desktop?.platform !== 'win32-x64' ||
        !parseVersion(desktop.version)) return;
    const [bundledPath, loadedPath, executable] = await Promise.all([
      fsp.realpath(path.join(root, 'extensions', 'rocketbrain')),
      fsp.realpath(context.extensionPath),
      fsp.realpath(process.execPath),
    ]);
    if (bundledPath.toLowerCase() !== loadedPath.toLowerCase() ||
        executable.toLowerCase() !== path.join(directory, 'Rocketbrain.exe').toLowerCase()) return;
    return { version: desktop.version, updateChannel: desktop.updateChannel, directory, storage };
  } catch {
    return undefined;
  }
}

function progress(vscode, title, operation, lifetimeSignal) {
  return vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title,
    cancellable: true,
  }, async (progressUi, token) => {
    const controller = new AbortController();
    const onCancellation = token.onCancellationRequested(() => controller.abort());
    const onLifetimeAbort = () => controller.abort();
    lifetimeSignal?.addEventListener('abort', onLifetimeAbort, { once: true });
    if (token.isCancellationRequested) controller.abort();
    if (lifetimeSignal?.aborted) controller.abort();
    try {
      return await operation(controller.signal, progressUi);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      onCancellation.dispose();
      lifetimeSignal?.removeEventListener('abort', onLifetimeAbort);
    }
  });
}

async function verifyPublisher(file, expectedStatus) {
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "Import-Module (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1')",
    '(Microsoft.PowerShell.Security\\Get-AuthenticodeSignature -LiteralPath $env:ROCKETBRAIN_INSTALLER_PATH).Status.ToString()',
  ].join('\n');
  let status;
  try {
    ({ stdout: status } = await runFile(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      env: {
        SystemRoot: systemRoot,
        PATH: path.join(systemRoot, 'System32'),
        ROCKETBRAIN_INSTALLER_PATH: file,
      },
      windowsHide: true,
      // A busy computer takes more than 20 seconds to start PowerShell, and the whole download would be thrown away.
      timeout: 120_000,
      maxBuffer: 16 * 1024,
    }));
  } catch {
    throw new Error('Windows could not verify the installer publisher.');
  }
  if (status.trim() !== (expectedStatus === 'signed' ? 'Valid' : 'NotSigned')) {
    throw new Error('The installer’s Windows signature did not match its release receipt.');
  }
}

async function startInstaller(file, directory, onExit, canLaunch = () => true) {
  if (!canLaunch()) return false;
  const args = [`/DIR=${directory}`];
  const isolated = await fsp.lstat(path.join(directory, '.rocketbrain-isolated')).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  if (!canLaunch()) return false;
  if (isolated) args.push('/RB_ISOLATED=1');
  const installer = spawn(file, args, { cwd: path.dirname(file), detached: true, stdio: 'ignore' });
  installer.once('exit', onExit);
  await new Promise((resolve, reject) => {
    installer.once('spawn', resolve);
    installer.once('error', reject);
  });
  installer.unref();
  return true;
}

async function registerDesktopUpdater(context, vscode, options = {}) {
  const installed = await installedDesktop(context, vscode);
  if (!installed) return;
  const { version } = installed;

  const updater = options.updater || makeUpdater();
  const start = options.startInstaller || startInstaller;
  const now = options.now || Date.now;
  const setTimer = options.setTimer || setTimeout;
  const clearTimer = options.clearTimer || clearTimeout;
  const readPolicy = () => {
    const configuration = vscode.workspace?.getConfiguration?.('rocketbrain.desktop');
    const selected = configuration?.get?.('updateChannel', 'installed');
    return {
      automatic: configuration?.get?.('autoCheckUpdates', true) !== false,
      channel: selected === 'stable' || selected === 'development' ? selected : installed.updateChannel,
    };
  };
  const directory = path.join(installed.storage, 'desktop-updates');
  const savedNext = context.globalState?.get?.(nextCheckKey, 0);
  let nextCheck = Number.isSafeInteger(savedNext) && savedNext > now() &&
    savedNext <= now() + normalCheckInterval ? savedNext : 0;
  let manualRunning = false, disposed = false, timer, backgroundController;
  let activeBackgroundCheck, activeBackgroundChannel, activeOffer, policyRevision = 0;
  const lifetime = new AbortController();
  async function recordNextCheck(delay) {
    nextCheck = now() + delay;
    try { await context.globalState?.update?.(nextCheckKey, nextCheck); }
    catch { /* Keep the in-memory interval when profile storage is unavailable. */ }
  }
  async function offer(candidate, isCurrent) {
    let download;
    let launched = false;
    try {
      if (disposed || !isCurrent()) return;
      const size = Math.ceil(candidate.installer.bytes / (1024 * 1024));
      const details = `Rocketbrain Desktop ${candidate.version} is available on GitHub. Installed version ${version}. Download size ${size} MB.`;
      const answer = await vscode.window.showInformationMessage(details,
        'Download Update', 'View Release', 'Remind Me Tomorrow');
      if (disposed) return;
      if (!isCurrent()) {
        if (answer) void vscode.window.showInformationMessage(
          'A newer Rocketbrain Desktop release is available in a later update notification.');
        return;
      }
      if (answer === 'View Release') {
        await vscode.env.openExternal(vscode.Uri.parse(candidate.releaseUrl));
        return;
      }
      if (answer === 'Remind Me Tomorrow') {
        await recordNextCheck(normalCheckInterval);
        return;
      }
      if (answer !== 'Download Update') return;

      download = await progress(vscode, `Downloading Rocketbrain Desktop ${candidate.version}`, async (signal, ui) => {
        let displayed = 0;
        const staged = await updater.stage(candidate, directory, signal, received => {
          const percentage = Math.floor(received * 100 / candidate.installer.bytes);
          if (percentage > displayed) {
            ui.report({ increment: percentage - displayed });
            displayed = percentage;
          }
        });
        if (signal.aborted) await staged.cleanup();
        signal.throwIfAborted();
        return staged;
      }, lifetime.signal);
      if (!download || disposed || !isCurrent()) return;

      const unsigned = candidate.installer.authenticode !== 'signed';
      const publisher = unsigned
        ? 'This installer is unsigned. Windows may show a publisher warning.'
        : 'Windows will verify the installer’s publisher signature before launch.';
      const confirmation = await vscode.window.showWarningMessage(
        `Quit Rocketbrain to install version ${candidate.version}?`,
        { modal: true, detail: `The downloaded installer passed its SHA-256 check. ${publisher}\n\nSave any work you want to keep. The installer will wait until Rocketbrain closes.` },
        'Quit & Install',
      );
      if (confirmation !== 'Quit & Install' || disposed || !isCurrent()) return;
      await verifyPublisher(download.file, candidate.installer.authenticode);
      await verifyFile(download.file, candidate.installer);
      if (disposed || !isCurrent()) return;
      // After Cancel the window stays, and an installer that waits for its end would install whenever somebody closes the IDE later.
      if (await vscode.commands.executeCommand('rocketbrain.desktop.endPrograms') === false || disposed || !isCurrent()) return;
      launched = await start(download.file, installed.directory, download.cleanup,
        () => !disposed && isCurrent());
      if (!launched) return;
      await vscode.commands.executeCommand('workbench.action.quit');
    } finally {
      if (download && !launched) await download.cleanup();
    }
  }
  async function showOffer(candidate, manual = false) {
    if (disposed) return;
    if (activeOffer && compareVersions(parseVersion(candidate.version), parseVersion(activeOffer.version)) <= 0) {
      if (manual) void vscode.window.showInformationMessage(
        `Rocketbrain Desktop ${activeOffer.version} is already available in the update notification.`);
      return;
    }
    const entry = { version: candidate.version };
    activeOffer = entry;
    entry.pending = offer(candidate, () => activeOffer === entry);
    try { await entry.pending; }
    finally { if (activeOffer === entry) activeOffer = undefined; }
  }
  async function awaitCheck(pending, signal) {
    signal.throwIfAborted();
    let onAbort;
    try {
      return await Promise.race([pending, new Promise((_, reject) => {
        onAbort = () => reject(signal.reason || new Error('Update check cancelled.'));
        signal.addEventListener('abort', onAbort, { once: true });
      })]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }
  const reportError = error => void vscode.window.showErrorMessage(
    `Rocketbrain Desktop update could not continue. ${error instanceof Error ? error.message : String(error)}`);
  context.subscriptions.push(vscode.commands.registerCommand(checkCommand, async () => {
    if (disposed) return;
    if (manualRunning) {
      void vscode.window.showInformationMessage('A Rocketbrain Desktop update check is already open.');
      return;
    }
    manualRunning = true;
    let finished = false, policyChanged = false, candidate;
    const policy = readPolicy();
    const revision = policyRevision;
    try {
      candidate = await progress(vscode, 'Checking GitHub for Rocketbrain Desktop updates', async signal => {
        const update = activeBackgroundCheck && activeBackgroundChannel === policy.channel
          ? await awaitCheck(activeBackgroundCheck, signal)
          : await updater.check(version, signal, policy.channel);
        signal.throwIfAborted();
        if (revision !== policyRevision) { policyChanged = true; return; }
        finished = true;
        return update;
      }, lifetime.signal);
      if (finished && !disposed) await recordNextCheck(normalCheckInterval);
    } catch (error) { if (!disposed) reportError(error); }
    finally { manualRunning = false; }
    if (policyChanged && !disposed) {
      void vscode.window.showInformationMessage('Update settings changed. Check for updates again.');
      return;
    }
    if (!finished || disposed) return;
    if (!candidate) {
      void vscode.window.showInformationMessage(`Rocketbrain Desktop ${version} is up to date on its release channel.`);
      return;
    }
    try { await showOffer(candidate, true); }
    catch (error) { if (!disposed) reportError(error); }
  }));
  await vscode.commands.executeCommand('setContext', 'rocketbrain.desktopUpdaterAvailable', true);
  context.subscriptions.push({ dispose() {
    disposed = true;
    lifetime.abort();
    if (timer) clearTimer(timer);
    backgroundController?.abort();
  } });
  if (context.globalState?.get && context.globalState?.update) {
    const backgroundCheck = async () => {
      const policy = readPolicy();
      if (disposed || !policy.automatic || manualRunning || activeBackgroundCheck || now() < nextCheck) return;
      backgroundController = new AbortController();
      const pending = updater.check(version, backgroundController.signal, policy.channel);
      activeBackgroundCheck = pending; activeBackgroundChannel = policy.channel;
      let checked = false;
      try {
        const candidate = await pending;
        if (disposed || backgroundController.signal.aborted || !readPolicy().automatic ||
            readPolicy().channel !== policy.channel) return;
        checked = true;
        await recordNextCheck(normalCheckInterval);
        if (candidate) void showOffer(candidate).catch(error => {
          if (!disposed) reportError(error);
        });
      } catch (error) {
        if (!disposed) {
          if (checked) reportError(error);
          else await recordNextCheck(failedCheckInterval);
        }
      } finally {
        if (activeBackgroundCheck === pending) {
          activeBackgroundCheck = undefined; activeBackgroundChannel = undefined;
        }
        backgroundController = undefined;
      }
    };
    const schedule = () => {
      if (timer) clearTimer(timer);
      timer = undefined;
      if (disposed || !readPolicy().automatic) return;
      const delay = Math.min(normalCheckInterval, Math.max(startupCheckDelay, nextCheck - now()));
      timer = setTimer(() => backgroundCheck().finally(schedule), delay);
      timer?.unref?.();
    };
    const onConfigurationChanged = vscode.workspace?.onDidChangeConfiguration?.(event => {
      if (!event.affectsConfiguration?.(autoCheckSetting) && !event.affectsConfiguration?.(channelSetting)) return;
      policyRevision++;
      backgroundController?.abort();
      activeOffer = undefined;
      nextCheck = 0;
      void context.globalState.update(nextCheckKey, 0).catch(() => {});
      schedule();
    });
    if (onConfigurationChanged) context.subscriptions.push(onConfigurationChanged);
    schedule();
  }
}

module.exports = { registerDesktopUpdater, verifyPublisher, startInstaller };
