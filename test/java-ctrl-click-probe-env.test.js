'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { isolatedDesktopEnvironment } = require('./helpers/isolated-desktop-env.cjs');

test('installed Java probe excludes inherited cloud and database credentials', () => {
  const environment = isolatedDesktopEnvironment({
    Path: 'C:\\Windows\\System32', APPDATA: 'C:\\Fixture\\profile\\AppData\\Roaming',
    USERPROFILE: 'C:\\Fixture\\profile', TEMP: 'C:\\Temp',
    GH_TOKEN: 'private-github-token', GITHUB_TOKEN: 'another-private-token',
    GHE_TOKEN: 'enterprise-token', DATABASE_URL: 'mysql://user:password@host/db',
    MYSQL_PASSWORD: 'mysql-secret', AWS_SECRET_ACCESS_KEY: 'cloud-secret',
    ROCKETBRAIN_PRIVATE_TOKEN: 'private-token', GIT_ASKPASS: 'credential-helper',
    ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--inspect'
  }, {
    RB_CTRL_CLICK_FILE: 'C:\\fixture\\App.java', GIT_TERMINAL_PROMPT: '0'
  });
  assert.deepEqual(environment, {
    Path: 'C:\\Windows\\System32', APPDATA: 'C:\\Fixture\\profile\\AppData\\Roaming',
    USERPROFILE: 'C:\\Fixture\\profile', TEMP: 'C:\\Temp',
    RB_CTRL_CLICK_FILE: 'C:\\fixture\\App.java', GIT_TERMINAL_PROMPT: '0'
  });
});
