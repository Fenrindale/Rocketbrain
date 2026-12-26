'use strict';

const { GAPS } = require('./engine');
const { line, part } = require('./routines-parts');

// What H2 has of routines: triggers that call a class. Its aliases are definitions, see definitions.js.

const rules = {
  // CALL begins a line below CREATE, and not to the right of it like the other parts. The second event and the options stand in the statement itself and not in the part before them.
  'create-trigger'(node, box, at) {
    box.goesOn = true; at.until(box, node.target); at.node(node.target, box, { indent: at.step }); let own = box; const take = into => at.take(into, into === box ? { indent: at.step } : undefined);
    while (at.leaf && !at.sign(';')) {
      if (at.is('CALL')) { own = line(at, box); own.goesOn = true; at.take(own); at.rest(own, { gap: GAPS.SPACE }); return; }
      if (at.is('BEFORE', 'AFTER', 'INSTEAD', 'ON', 'FOR')) own = part(at, box, { gap: GAPS.LINE }); else if (at.is('QUEUE', 'NOWAIT', 'AS')) own = box; const isLast = at.sign(','); take(own); if (isLast) own = box;
    }
    at.rest(box);
  }
};

module.exports = { rules };
