'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const links = read('docs/ui-control-requirement-links-20261203.json');
const review = read('docs/ui-control-review-decisions-20261203.json');
const mixed = read('docs/ui-control-mixed-row-decisions-20261203.json');

test('all 696 originally orphaned UI rows have an explicit, non-inflating disposition', () => {
  const reviewedPages = links.pages.filter(page => page.reviewedDecision);
  assert.equal(reviewedPages.length, 61);
  assert.equal(reviewedPages.reduce((count, page) => count + page.rows.length, 0), 696);
  assert.equal(review.decisions.length, 61);
  assert.equal(links.counts.newlyLinkedContextRows, 103);
  assert.equal(links.counts.orphanRows, 593);
  assert.equal(links.counts.directRowAcceptanceContracts, 0);
  assert.equal(links.counts.installedPairedRows, 0);
  for (const page of reviewedPages) {
    if (page.reviewedDecision.kind.startsWith('existing-')) {
      assert.ok(page.canonicalContextIds.length, page.id);
      assert.equal(page.association, 'page-context-only', page.id);
    } else {
      assert.equal(page.association, 'orphan-unmapped', page.id);
    }
  }
});

test('partial contracts and conditional or reference rows stay visibly unresolved', () => {
  const byId = new Map(links.pages.map(page => [page.id, page]));
  for (const page of links.pages.filter(page => page.reviewedDecision?.kind === 'existing-partial-context')) {
    assert.ok(page.reviewedDecision.candidateIds.length, page.id);
  }
  const macros = byId.get('DG-UI-built-in-macros');
  assert.equal(macros.rows.length, 57);
  assert.equal(macros.reviewedDecision.kind, 'reference-data-not-control');
  assert.equal(macros.association, 'orphan-unmapped');
  for (const slug of ['tsqlt-test', 'utplsql-test', 'run-debug-configuration-shell-script']) {
    const page = byId.get('DG-UI-' + slug);
    assert.equal(page.reviewedDecision.kind, 'conditional-gap');
    assert.equal(page.applicability, 'conditional-review');
    assert.equal(page.association, 'orphan-unmapped');
  }
  assert.equal(links.counts.applicabilityReviewRows, 470);
});

test('the two mixed settings pages retain 145 distinct option gaps and their conditions', () => {
  const byId = new Map(links.pages.map(page => [page.id, page]));
  const pages = ['DG-UI-advanced-settings', 'DG-UI-settings-tools-database-other'].map(id => byId.get(id));
  assert.deepEqual(pages.map(page => page.rows.length), [138, 7]);
  assert.equal(mixed.decisions.length, 145);
  assert.equal(mixed.candidateGroups.length, 37);
  assert.equal(links.counts.mixedRowDispositionRows, 145);
  assert.deepEqual([
    links.counts.mixedCoreSettingRows,
    links.counts.mixedConditionalSettingRows,
    links.counts.mixedPlatformDeferredRows
  ], [89, 55, 1]);
  for (const page of pages) {
    assert.equal(page.association, 'orphan-unmapped');
    for (const row of page.rows) {
      assert.ok(row.reviewedDisposition, row.id);
      assert.ok(row.reviewedDisposition.candidateIds.length, row.id);
      assert.equal(row.association, 'orphan-unmapped', row.id);
      if (row.reviewedDisposition.kind !== 'setting-gap') {
        assert.ok(row.reviewedDisposition.condition, row.id);
      }
    }
  }
  const macOnly = pages[0].rows.find(row => row.id === 'DG-UI-advanced-settings:T35R3');
  assert.equal(macOnly.reviewedDisposition.kind, 'platform-deferred-setting-gap');
  assert.equal(macOnly.applicability, 'platform-deferred-review');
  assert.ok(pages[1].rows.every(row => row.reviewedDisposition.expectedEffect));
  assert.equal(links.counts.directRowAcceptanceContracts, 0);
  assert.equal(links.counts.installedPairedRows, 0);
});
