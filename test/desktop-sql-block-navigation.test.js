'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sqlBlockDestination } = require('../src/db/sql-format-script');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');

const program = [
  'CREATE PROCEDURE demo(IN amount INT)',
  'main: BEGIN',
  "  SET @description = 'BEGIN END IF';",
  '  IF (amount > 0) THEN',
  '    CASE',
  '      WHEN amount > 5 THEN',
  "        SET @value = CASE WHEN amount > 10 THEN 'large' ELSE 'small' END;",
  '      ELSE',
  '        SET @value = IF(amount > 0, 1, 0); -- END IF',
  '    END CASE;',
  '  END IF;',
  'END main'
].join('\r\n');

test('navigates nested program blocks and moves to the next enclosing block at a boundary', () => {
  const script = ['SELECT 1;', 'DELIMITER $$', program + '$$', 'DELIMITER ;', 'SELECT 2;'].join('\r\n');
  const inside = script.indexOf('@value');
  const caseStart = script.indexOf('CASE'), caseEnd = script.indexOf('END CASE;');
  const ifStart = script.indexOf('IF (amount'), ifEnd = script.indexOf('END IF;');
  const begin = script.indexOf('main: BEGIN') + 'main: '.length, end = script.indexOf('END main');
  assert.equal(sqlBlockDestination(script, inside, 'start'), caseStart);
  assert.equal(sqlBlockDestination(script, inside, 'end'), caseEnd);
  assert.equal(sqlBlockDestination(script, caseStart, 'start'), ifStart);
  assert.equal(sqlBlockDestination(script, caseEnd, 'end'), ifEnd);
  assert.equal(sqlBlockDestination(script, ifStart, 'start'), begin);
  assert.equal(sqlBlockDestination(script, ifEnd, 'end'), end);
  assert.equal(sqlBlockDestination(script, begin, 'start'), begin);
  assert.equal(sqlBlockDestination(script, end, 'end'), end);
  assert.equal(sqlBlockDestination(script, script.indexOf('SELECT 2;'), 'start'), undefined);
});

test('supports an undelimited stored object and MariaDB anonymous labeled loops and handlers', () => {
  assert.equal(sqlBlockDestination(program, program.indexOf('@description'), 'end'), program.indexOf('END main'));
  const script = [
    'outer_block: BEGIN NOT ATOMIC',
    '  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN',
    '    SET @handler_called = 1;',
    '  END;',
    '  `loop_name`: REPEAT',
    '    SET @iterations = @iterations + 1;',
    '  UNTIL @iterations > 10 END REPEAT `loop_name`;',
    'END outer_block;'
  ].join('\n');
  const sqlMode = { dialect: 'mariadb' };
  assert.equal(sqlBlockDestination(script, script.indexOf('@handler_called'), 'start', sqlMode),
    script.indexOf('BEGIN', script.indexOf('HANDLER')));
  assert.equal(sqlBlockDestination(script, script.indexOf('@iterations'), 'end', sqlMode), script.indexOf('END REPEAT'));
  assert.equal(sqlBlockDestination(script, script.indexOf('END REPEAT'), 'end', sqlMode), script.indexOf('END outer_block'));
  assert.equal(sqlBlockDestination(script, script.indexOf('@iterations'), 'start', { dialect: 'mysql' }), undefined);

  const conditional = 'IF 1 = 1 THEN\n  SELECT 1;\nEND IF;';
  assert.equal(sqlBlockDestination(conditional, conditional.indexOf('SELECT'), 'start', sqlMode), 0);
  assert.equal(sqlBlockDestination(conditional, conditional.indexOf('SELECT'), 'end', sqlMode), conditional.indexOf('END IF'));
});

test('leaves transactions, expressions, and incomplete or ambiguous blocks to bracket navigation', () => {
  const sources = [
    'BEGIN WORK; SELECT CASE WHEN 1 THEN 2 END; COMMIT;',
    'SELECT IF(1, "BEGIN", "END");',
    'CREATE PROCEDURE demo() BEGIN IF 1=1 THEN SELECT 1; END WHILE; END;',
    'CREATE PROCEDURE demo() BEGIN SELECT 1;',
    'DELIMITER $$\nCREATE PROCEDURE demo() BEGIN SELECT 1; END;',
    'CREATE PROCEDURE demo() BEGIN SELECT /* unterminated comment END;'
  ];
  for (const source of sources) {
    assert.equal(sqlBlockDestination(source, source.indexOf('SELECT'), 'start', null), undefined, source);
    assert.equal(sqlBlockDestination(source, source.indexOf('SELECT'), 'end', { dialect: 'mariadb' }), undefined, source);
  }
});

test('desktop commands move or extend from the original anchor and retain bracket fallback', async () => {
  const commands = new Map(), fallback = [];
  const disposable = { dispose() {} };
  class Selection {
    constructor(anchor, active) { this.anchor = anchor; this.active = active; }
    isEqual(other) { return this.anchor === other.anchor && this.active === other.active; }
  }
  const active = program.indexOf('@value');
  const caseStart = program.indexOf('CASE'), caseEnd = program.indexOf('END CASE');
  const document = { languageId: 'sql', getText: () => program, offsetAt: value => value, positionAt: value => value };
  const editor = {
    document, selection: new Selection(active, active), get selections() { return [this.selection]; },
    revealRange(selection) { this.revealed = selection; }
  };
  const vscode = {
    env: { clipboard: {} }, ThemeColor: class {}, Selection,
    CodeActionKind: { RefactorRewrite: {} }, languages: { registerCodeActionsProvider: () => disposable },
    window: { activeTextEditor: editor, createTextEditorDecorationType: () => disposable, onDidChangeActiveTextEditor: () => disposable },
    workspace: { onDidChangeTextDocument: () => disposable },
    commands: {
      registerCommand(id, handler) { commands.set(id, handler); return disposable; },
      executeCommand(id, options) { fallback.push({ id, options }); }
    }
  };
  registerDesktopEditorShortcuts(vscode, { subscriptions: [] }, { getSqlOptions: () => null });
  const invoke = suffix => commands.get('rocketbrain.editor.' + suffix)();
  await invoke('blockStart');
  assert.deepEqual(editor.selection, new Selection(caseStart, caseStart));
  editor.selection = new Selection(active, active);
  await invoke('blockEnd');
  assert.deepEqual(editor.selection, new Selection(caseEnd, caseEnd));
  editor.selection = new Selection(active + 3, active);
  await invoke('selectToBlockStart');
  assert.deepEqual(editor.selection, new Selection(active + 3, caseStart));
  editor.selection = new Selection(active - 3, active);
  await invoke('selectToBlockEnd');
  assert.deepEqual(editor.selection, new Selection(active - 3, caseEnd));
  assert.equal(editor.revealed, editor.selection);
  assert.deepEqual(fallback, []);

  document.languageId = 'java';
  await invoke('blockStart');
  document.languageId = 'sql';
  document.getText = () => 'SELECT (1);';
  editor.selection = new Selection(8, 8);
  await invoke('blockEnd');
  assert.deepEqual(fallback, Array.from({ length: 2 }, () => ({
    id: 'editor.action.selectToBracket', options: { selectBrackets: true }
  })));
});
