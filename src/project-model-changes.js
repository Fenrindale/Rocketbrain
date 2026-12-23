'use strict';

// The Java project model tells a change whenever a run starts or ends and when the engine is another one, also when nothing in it is different.
// What reads folders again or asks the Java engine because of it is told only when the part it goes by is another one than the last time, or
// when the engine has taken in a build since then.

/** What the Project view shows of the modules: everything but the files of their packages, which it reads from the folders itself. */
const modulesInView = projects => projects.map(({ sourceRoots, ...project }) => ({ ...project,
  sourceRoots: (sourceRoots ?? []).map(({ packages, ...root }) => root) }));

/** Which Java engine answers and whether it has read everything: the members in the Project view and the numbers of code vision are its answers. */
const engineOf = java => [java.getState().ready, java.engineProcess?.()?.pid];

/**
 * Calls tell() after a change of the model in which part(projects) gives another answer than before, and after each reading of the model that
 * follows an import, a reload or another classpath (buildReadings). What the engine has learnt then does not have to show in the projects:
 * they name no library of the tests, and the same library may only have been missing until now.
 */
function onDidChangeModel(workbench, part, tell) {
  const textNow = () => { try { const { projects, buildReadings } = workbench.getSnapshot(); return JSON.stringify([buildReadings, part(projects)]); } catch { return undefined; } };
  let told = textNow();
  return workbench.onDidChange(() => {
    const text = textNow();
    // A model that could not be compared counts as another one.
    if (text !== undefined && text === told) return;
    told = text;
    tell();
  });
}

module.exports = { engineOf, modulesInView, onDidChangeModel };
