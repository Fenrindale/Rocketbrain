'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const marker = 'rb_agent_sessions_fixture';
const sqlFixture = 'agent-sessions-keymap.sql';
const peerLabel = 'Owned ACP Fixture';
const journal = '.rb-agent-sessions-fixture.jsonl';
const timeout = 10000;
const proofLabels = { D193: 'Database tool windows → Alt+2' };
const panel = page => page.locator('[id="workbench.parts.panel"]');
const titlebar = page => page.locator('.rb-workbench-tool-rail');
const picker = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"] .monaco-editor.focused .view-line');
const sessionRow = (page, title) => panel(page).locator('.monaco-list-row:visible').filter({ hasText: title }).first();
const action = (scope, label) => scope.locator('.action-label:visible')
  .and(scope.locator('[aria-label^="' + label + '"], [title^="' + label + '"]')).first();

function seedAgentSessionsFixture(project) {
  const peer = path.join(project, 'rb-owned-agent-sessions-peer.cjs');
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'acp-agent-sessions-peer.cjs'), peer, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(project, '.rb-agent-sessions-owner'), 'Rocketbrain local ACP fixture', { flag: 'wx' });
  fs.writeFileSync(path.join(project, sqlFixture), 'SELECT 1 AS ' + marker + ';\n', { flag: 'wx' });
  return { 'rocketbrain.agentSessions.profiles': [{ label: peerLabel, executable: process.execPath, args: [peer] }] };
}

async function submit(page, text) {
  const input = picker(page).locator('input').first();
  await input.fill(text, { timeout });
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout });
}

async function begin(page, title) {
  await action(panel(page), 'Start Agent Session').click({ timeout });
  await picker(page).getByText(peerLabel, { exact: true }).click({ timeout });
  await submit(page, title);
}

function observed(project) {
  const name = path.join(project, journal);
  if (!fs.existsSync(name)) return [];
  const completeLines = fs.readFileSync(name, 'utf8').split('\n').slice(0, -1);
  return completeLines.map(line => JSON.parse(line));
}

async function waitForPeerEvent(project, check) {
  const deadline = Date.now() + timeout;
  do {
    const match = observed(project).find(check);
    if (match) return match;
    await pause(75);
  } while (Date.now() < deadline);
  throw Error('The owned ACP peer did not receive the expected protocol event.');
}

async function exerciseAgentSessions(page, step, project) {
  await openSqlFixture(page, sqlFixture);
  await placeCursor(page, marker, 0);
  await titlebar(page).getByRole('button', { name: 'Agent Sessions', exact: true }).first().waitFor({ timeout });
  await page.keyboard.press('Alt+Digit2');
  await action(panel(page), 'Start Agent Session').waitFor({ timeout });
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('[id="workbench.parts.panel"]')),
    undefined, { timeout });

  const title = 'Explain the owned fixture';
  await begin(page, title);
  const first = await waitForPeerEvent(project, event => event.method === 'session/prompt' && event.text === title);
  const row = sessionRow(page, title);
  await row.getByText('Completed · ' + peerLabel, { exact: true }).waitFor({ timeout });
  await row.dblclick({ timeout });
  await editor(page).filter({ hasText: 'Owned fixture answer: ' + title }).first().waitFor({ timeout });

  await row.hover({ timeout });
  await action(row, 'Continue Agent Session').click({ timeout });
  const followup = 'Continue the owned fixture';
  await submit(page, followup);
  const second = await waitForPeerEvent(project, event => event.method === 'session/prompt' && event.text === followup);
  assert.equal(second.sessionId, first.sessionId);
  assert.ok(observed(project).some(event => event.method === 'session/load' && event.sessionId === first.sessionId));
  await row.dblclick({ timeout });
  await editor(page).filter({ hasText: 'Owned fixture answer: ' + followup }).first().waitFor({ timeout });

  const hold = 'Hold the fixture prompt';
  await begin(page, hold);
  const held = await waitForPeerEvent(project, event => event.method === 'session/prompt' && event.text === hold);
  assert.notEqual(held.sessionId, first.sessionId);
  const running = sessionRow(page, hold);
  await running.getByText('Running · ' + peerLabel, { exact: true }).waitFor({ timeout });
  await running.hover({ timeout });
  await action(running, 'Cancel Agent Prompt').click({ timeout });
  await running.getByText('Cancelled · ' + peerLabel, { exact: true }).waitFor({ timeout });
  await waitForPeerEvent(project, event => event.method === 'session/cancel' && event.sessionId === held.sessionId);

  await openSqlFixture(page, sqlFixture);
  await placeCursor(page, marker, 0);
  await page.keyboard.press('Alt+Digit2');
  await sessionRow(page, title).getByText('Completed · ' + peerLabel, { exact: true }).waitFor({ timeout });
  step(proofLabels.D193, 'Opened the Agent Sessions tool window, ran a configured local ACP peer, viewed its exact replies, continued the same session, and cancelled a separate prompt.');
}

module.exports = { seedAgentSessionsFixture, exerciseAgentSessions, proofLabels };
