'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { provision } = require('../../scripts/java-provision');

const controller = new AbortController();
parentPort.on('message', message => {
  if (message?.type === 'cancel') controller.abort();
});

void provision({
  target: workerData.target,
  'java-home': workerData.javaHome,
  jdkOnly: workerData.jdkOnly === true,
  signal: controller.signal,
  onProgress(message, stage) { parentPort.postMessage({ type: 'progress', message, stage }); }
}).then(result => {
  parentPort.postMessage({ type: 'result', result });
  parentPort.close();
}, error => {
  parentPort.postMessage({ type: 'error', name: error.name, message: error.message });
  parentPort.close();
});
