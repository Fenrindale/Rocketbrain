'use strict';

// The places in the source that the recheck of the P0 screens names are still there (the check runs on every push; see source-checks.yml).

const test = require('node:test');

test('the recheck of the P0 screens names places that exist', () => { require('../scripts/check-p0-source-recheck'); });
