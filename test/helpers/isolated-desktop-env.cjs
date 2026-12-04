'use strict';

// A UI probe launches an extension host. Inherit only Windows process basics;
// account, database, cloud and developer shell credentials stay in the parent.
const WINDOWS_PROCESS_VARIABLES = new Set([
  'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS',
  'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS'
]);

function isolatedDesktopEnvironment(source, explicit = {}) {
  const environment = Object.fromEntries(Object.entries(source).filter(([name, value]) =>
    WINDOWS_PROCESS_VARIABLES.has(name.toUpperCase()) && typeof value === 'string'));
  return {...environment, ...explicit};
}

module.exports = { isolatedDesktopEnvironment };
