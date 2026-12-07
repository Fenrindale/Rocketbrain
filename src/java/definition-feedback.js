'use strict';

const unavailable = Object.freeze({
  'java-mode-inactive': ['Java mode', 'Switch to Java mode to start Java navigation.', 'rocketbrain.mode.intellij'],
  'workspace-untrusted': ['Project trust', 'Trust this project before Java navigation can start.', 'workbench.trust.manage'],
  'java-disabled': ['Java disabled', 'Enable Java support in Java Setup.', 'rocketbrain.java.setup'],
  'engine-unconfigured': ['Java setup', 'Configure the JDK and Java language engine in Java Setup.', 'rocketbrain.java.setup']
});

function definitionFeedback(phase, reason, engineState) {
  let entry;
  if (phase === 'unavailable') entry = unavailable[reason] ||
    (reason === 'container-owned' || reason === 'disposed' ? null :
      ['Navigation unavailable', 'Java navigation is unavailable. Check Java Setup.', 'rocketbrain.java.setup']);
  else if (phase === 'startup-incomplete') {
    entry = engineState === 'configuration-required' ? unavailable['engine-unconfigured'] :
      engineState === 'restricted' ? unavailable['workspace-untrusted'] :
      engineState === 'disabled' ? unavailable['java-disabled'] :
      engineState === 'eclipse-review-required'
        ? ['Project import', 'Review this project before Java navigation can start.',
          'rocketbrain.java.projectFromExistingSources'] :
      ['Engine not running', 'The Java engine has not started. Start it from Java Setup.', 'rocketbrain.java.setup'];
  } else if (phase === 'startup-error' || phase === 'jdt-error')
    entry = ['Definition error', 'Java navigation failed. Check Java Setup and the Java log.', 'rocketbrain.java.setup'];
  else if (phase === 'provider-missing')
    entry = ['Definition unavailable', 'The Java definition provider is not ready. Restart Java from Java Setup.', 'rocketbrain.java.setup'];
  else if (phase === 'jdt-indexing-timeout')
    entry = ['Still importing', 'Java project indexing has not finished. Review project analysis before retrying navigation.', 'rocketbrain.java.setup'];
  else if (phase === 'jdt-empty')
    entry = ['No declaration', 'No declaration was found for this symbol. Check the imported source roots in Java Projects.', 'rocketbrain.javaProjects.focus'];
  return entry ? { label: entry[0], message: entry[1], command: entry[2] } : null;
}

const clearsDefinitionFeedback = phase => ['request', 'jdt-result', 'source-index-result',
  'local-source-result'].includes(phase);

module.exports = { definitionFeedback, clearsDefinitionFeedback };
