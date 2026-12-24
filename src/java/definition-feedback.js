'use strict';

const unavailable = Object.freeze({
  'java-mode-inactive': ['Java mode', 'Switch to Java mode to start Java navigation.', 'rocketbrain.mode.intellij'],
  'workspace-untrusted': ['Project trust', 'Trust this project before Java navigation can start.', 'workbench.trust.manage'],
  'java-disabled': ['Java disabled', 'Java support is turned off. Click to turn it on.', 'rocketbrain.java.engineProblem'],
  'engine-unconfigured': ['Project JDK', 'Java navigation needs a project JDK and the Java engine. Click to see what is missing.', 'rocketbrain.java.engineProblem']
});

function definitionFeedback(phase, reason, engineState) {
  let entry;
  if (phase === 'unavailable') entry = unavailable[reason] ||
    (reason === 'container-owned' || reason === 'disposed' ? null :
      ['Navigation unavailable', 'Java navigation is unavailable. Click to see what is missing.', 'rocketbrain.java.engineProblem']);
  else if (phase === 'startup-incomplete') {
    entry = engineState === 'configuration-required' ? unavailable['engine-unconfigured'] :
      engineState === 'restricted' ? unavailable['workspace-untrusted'] :
      engineState === 'disabled' ? unavailable['java-disabled'] :
      engineState === 'eclipse-review-required'
        ? ['Project import', 'Review this project before Java navigation can start.',
          'rocketbrain.java.projectFromExistingSources'] :
      ['Engine not running', 'The Java engine has not started. Click to start it.', 'rocketbrain.java.start'];
  } else if (phase === 'startup-error' || phase === 'jdt-error')
    entry = ['Definition error', 'Java navigation failed. Click to open the Java log.', 'rocketbrain.java.navigationDiagnostics'];
  else if (phase === 'provider-missing')
    entry = ['Definition unavailable', 'The Java definition provider is not ready. Click to restart the Java engine.', 'rocketbrain.java.restart'];
  else if (phase === 'jdt-indexing-timeout')
    entry = ['Still importing', 'Java project indexing has not finished. Review project analysis before retrying navigation.', 'rocketbrain.desktop.projectAnalysisDialog'];
  else if (phase === 'jdt-empty')
    entry = ['No declaration', 'No declaration was found for this symbol. Check the imported source roots in Java Projects.', 'rocketbrain.javaProjects.focus'];
  return entry ? { label: entry[0], message: entry[1], command: entry[2], isPassing: phase === 'jdt-empty' } : null;
}

// What was said about one word of the code goes after so long, in ms. What keeps navigation from working stays until that is another way.
const PASSING = 5000;
/** Answers what calls it off. */
function afterAWhile(run) { const timer = setTimeout(run, PASSING); timer.unref?.(); return () => clearTimeout(timer); }

const clearsDefinitionFeedback = phase => ['request', 'jdt-result', 'source-index-result',
  'local-source-result'].includes(phase);

module.exports = { afterAWhile, definitionFeedback, clearsDefinitionFeedback };
