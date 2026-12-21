'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { prepareRoutineRefactor, prepareRoutineSignature, prepareWorkspaceRoutineSignature,
  prepareWorkspaceRoutineSignatureFromInvocation, describeRoutineInvocation,
  prepareWorkspaceRoutineParameter } = require('../src/db/sql-routine-refactoring');
const { splitFormatScript } = require('../src/db/sql-format-script');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');

const options = { dialect: 'mysql', database: 'rocketbrain_fixture', sqlMode: [] };
const constant = '-(4 + 6) * 2';
const expression = 'local_value + (4 + 6)';
const selection = (source, selected) => ({ start: source.indexOf(selected), end: source.indexOf(selected) + selected.length });
const edits = (source, changes) => [...changes].sort((left, right) => right.start - left.start).reduce((result, edit) =>
  result.slice(0, edit.start) + edit.text + result.slice(edit.end), source);
const procedureSource = (name, selected, calls = []) => [
  'DELIMITER //', `CREATE PROCEDURE ${name}(IN factor BIGINT, OUT answer BIGINT)`, 'BEGIN',
  '  DECLARE local_value BIGINT DEFAULT 5;', '  SET local_value = factor * 2;', `  SET answer = ${selected};`, 'END//',
  'DELIMITER ;', ...calls, ''
].join('\n');
const functionSource = (name, selected) => [
  'DELIMITER //', `CREATE FUNCTION ${name}(factor BIGINT) RETURNS BIGINT DETERMINISTIC NO SQL`, 'BEGIN',
  `  RETURN ${selected};`, 'END//', 'DELIMITER ;', ''
].join('\n');
const signatureSource = (name, call = `CALL ${name}(8, @reordered, 15);`) => [
  'DELIMITER //', `CREATE PROCEDURE ${name}(IN units INT, OUT answer BIGINT, IN price BIGINT)`, 'BEGIN',
  '  SET answer = units * 100 + price;', 'END//', 'DELIMITER ;', call, ''
].join('\n');

test('Introduce Variable keeps the initializer at its original evaluation point and preserves existing declarations', () => {
  const source = procedureSource('calculate', expression).replaceAll('\n', '\r\n');
  const plan = prepareRoutineRefactor(source, selection(source, expression), options, 'variable');
  const after = edits(source, plan.plan('calculated'));
  assert.match(after, /BEGIN\r\n  DECLARE `calculated` BIGINT;\r\n  DECLARE local_value BIGINT DEFAULT 5;/);
  assert.match(after, /SET local_value = factor \* 2;\r\n  SET `calculated` = local_value \+ \(4 \+ 6\);\r\n  SET answer = `calculated`;/);
  assert.throws(() => plan.plan('LOCAL_VALUE'), /unused routine identifier/);
  const fn = functionSource('f_scope', '(factor + 2) * 3');
  const changed = edits(fn, prepareRoutineRefactor(fn, selection(fn, '(factor + 2) * 3'), options, 'variable').plan('value1'));
  assert.match(changed, /DECLARE `value1` BIGINT;\n  SET `value1` = \(factor \+ 2\) \* 3;\n  RETURN `value1`;/);
});

test('Introduce Parameter updates the exact procedure declaration and all proven same-file CALLs', () => {
  const source = procedureSource('calculate', constant, ['CALL calculate(2, @first);', 'CALL rocketbrain_fixture.calculate(3, @second);']);
  const plan = prepareRoutineRefactor(source, selection(source, constant), options, 'parameter');
  assert.equal(plan.callCount, 2);
  const after = edits(source, plan.plan('new_input'));
  assert.match(after, /\(IN factor BIGINT, OUT answer BIGINT, IN `new_input` BIGINT\)/);
  assert.match(after, /  SET answer = `new_input`;/);
  assert.match(after, /CALL calculate\(2, @first, -20\);\nCALL rocketbrain_fixture.calculate\(3, @second, -20\);/);
});

const decimalConstant = '(12.50 + 2.50) * 1.25';
const decimalComputation = '(subtotal * 1.25) + adjustment';
const selectedBranchOperand = '(subtotal * 1.25)';
const foldedDate = "DATE_ADD(DATE '2024-02-28', INTERVAL 1 DAY)";
const foldedText = "CONCAT('Ada''s', ' data')";
const dependentValue = '(units * rate) + adjustment + rate';

function dependentProcedure(name) {
  return ['DELIMITER //', `CREATE PROCEDURE ${name}(IN units INT, IN rate DECIMAL(10,4),`,
    'IN adjustment DECIMAL(10,4), OUT answer DECIMAL(25,4))', 'BEGIN', '  DECLARE marker INT DEFAULT 3;',
    '  SET answer = ' + dependentValue + ';', 'END//', 'DELIMITER ;', ''].join('\n');
}

function constantProcedure(name, type, constant) {
  return ['DELIMITER //', `CREATE PROCEDURE ${name}(IN flag INT, OUT answer ${type})`,
    'BEGIN', '  SET answer = ' + constant + ';', 'END//', 'DELIMITER ;', ''].join('\n');
}

function branchingDecimalFunction(name) {
  return ['DELIMITER //', `CREATE FUNCTION ${name}(selector INT, base DECIMAL(9,2), adjustment DECIMAL(9,2))`,
    'RETURNS DECIMAL(22,4) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE subtotal DECIMAL(9,2) DEFAULT base;',
    '  IF selector > 0 THEN', '    SET subtotal = subtotal - 0.25;',
    '    RETURN adjustment + ' + selectedBranchOperand + ';',
    '  ELSEIF selector = 0 THEN', '    RETURN adjustment;',
    '  ELSE', '    RETURN -1.0000;', '  END IF;', 'END//', 'DELIMITER ;', ''].join('\n');
}

const loopOperand = '(amount * 1.25)';

function loopingDecimalFunction(name, loop) {
  const before = ['DELIMITER //', 'CREATE FUNCTION ' + name + '(steps INT, base DECIMAL(9,2))',
    'RETURNS DECIMAL(22,4) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE total DECIMAL(17,4) DEFAULT 0;',
    '  DECLARE idx INT DEFAULT 0;'];
  const whileBody = ['  DECLARE amount DECIMAL(6,2) DEFAULT 2;', '  WHILE idx < steps DO', '    BEGIN',
    '      DECLARE amount DECIMAL(9,2) DEFAULT base;', '      SET amount = amount + idx * 0.25;',
    '      SET total = total + ' + loopOperand + ';', '    END;', '    SET idx = idx + 1;', '  END WHILE;',
    '  RETURN total + amount;'];
  const loopBody = ['  DECLARE amount DECIMAL(9,2) DEFAULT base;', '  repeat_amount: LOOP',
    '    IF steps IS NULL OR idx >= steps THEN', '      LEAVE repeat_amount;', '    END IF;',
    '    SET amount = amount + 0.25;', '    SET total = total + ' + loopOperand + ';',
    '    SET idx = idx + 1;', '  END LOOP repeat_amount;', '  RETURN total;'];
  return [...before, ...(loop === 'WHILE' ? whileBody : loopBody), 'END//', 'DELIMITER ;', ''].join('\n');
}

function repeatingCaseFunction(name, searched) {
  return ['DELIMITER //', 'CREATE FUNCTION ' + name + '(steps INT, selector INT, base DECIMAL(9,2))',
    'RETURNS DECIMAL(22,4) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE total DECIMAL(17,4) DEFAULT 0;',
    '  DECLARE idx INT DEFAULT 0;', '  bounded: REPEAT', '    SET idx = idx + 1;',
    searched ? '    CASE' : '    CASE selector',
    searched ? '      WHEN selector = 1 THEN' : '      WHEN 1 THEN', '        BEGIN',
    '          DECLARE amount DECIMAL(9,2) DEFAULT base;', '          SET amount = amount + idx * 0.25;',
    '          SET total = total + ' + loopOperand + ';', '        END;',
    searched ? '      WHEN selector = 2 THEN' : '      WHEN 2 THEN', '        SET total = total + 10;',
    '      ELSE', '        SET total = total - 1;', '    END CASE;',
    '  UNTIL steps IS NULL OR idx >= steps END REPEAT bounded;', '  RETURN total;', 'END//', 'DELIMITER ;', ''].join('\n');
}

function nullPredicateFunction(name, scoped) {
  const beginning = ['DELIMITER //', 'CREATE FUNCTION ' + name + '(selector INT, payload VARCHAR(12))',
    'RETURNS BOOLEAN DETERMINISTIC NO SQL', 'BEGIN'];
  const body = scoped ? ['  DECLARE answer TINYINT DEFAULT 0;', '  IF selector = 1 THEN',
    '    SET answer = payload IS NOT NULL;', '  ELSE', '    RETURN payload IS NULL;', '  END IF;', '  RETURN answer;'] :
    ['  RETURN payload IS NULL;'];
  return [...beginning, ...body, 'END//', 'DELIMITER ;', ''].join('\n');
}

function decimalProcedure(name, value, calls = []) {
  return ['DELIMITER //', `CREATE PROCEDURE ${name}(IN premium DECIMAL(12,2), OUT answer DECIMAL(12,2))`,
    'BEGIN', '  SET answer = ' + value + ';', '  SET answer = answer + premium;', 'END//', 'DELIMITER ;', ...calls, ''].join('\n');
}

function decimalFunction(name) {
  return ['DELIMITER //', `CREATE FUNCTION ${name}(base DECIMAL(12,2), adjustment DECIMAL(12,2))`,
    'RETURNS DECIMAL(12,2) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE subtotal DECIMAL(12,2) DEFAULT base;',
    '  SET subtotal = subtotal + 0.25;', '  RETURN ' + decimalComputation + ';', 'END//', 'DELIMITER ;', ''].join('\n');
}

test('computed decimals preserve the declared type and only move exact constants into CALL arguments', () => {
  const source = decimalFunction('decimal_return').replaceAll('\n', '\r\n');
  const local = prepareRoutineRefactor(source, selection(source, decimalComputation), options, 'variable');
  assert.equal(local.type, 'DECIMAL(12,2)');
  assert.match(edits(source, local.plan('held_amount')),
    /SET subtotal = subtotal \+ 0\.25;\r\n  SET `held_amount` = \(subtotal \* 1\.25\) \+ adjustment;\r\n  RETURN `held_amount`;/u);
  const name = 'rocketbrain_fixture.decimal_parameter';
  const call = `CALL ${name}(0.25, @answer);`;
  const draft = decimalProcedure(name, decimalConstant, [call]);
  const plan = prepareRoutineRefactor(draft, selection(draft, decimalConstant), options, 'parameter');
  assert.equal(plan.type, 'DECIMAL(12,2)');
  assert.match(edits(draft, plan.plan('held_decimal')), /IN `held_decimal` DECIMAL\(12,2\)/u);
  assert.ok(edits(draft, plan.plan('held_decimal')).includes(`CALL ${name}(0.25, @answer, 18.75);`));
  for (const unsupported of ['0.1 * 0.02', '12.50 / 2', 'ABS(12.50)', 'premium * 1.25',
    '(9223372036854775807 + 1) - 9223372036854775807 + 0.01']) {
    const source = decimalProcedure(name, unsupported, [call]);
    assert.throws(() => prepareRoutineRefactor(source, selection(source, unsupported), options, 'parameter'), undefined, unsupported);
  }
});

test('Introduce Variable keeps an exact decimal subexpression after writes and within its original IF branch', () => {
  const source = branchingDecimalFunction('branch_amount').replaceAll('\n', '\r\n');
  const plan = prepareRoutineRefactor(source, selection(source, selectedBranchOperand), options, 'variable');
  assert.equal(plan.type, 'DECIMAL(12,4)');
  const changed = edits(source, plan.plan('held_partial'));
  assert.match(changed, /BEGIN\r\n  DECLARE `held_partial` DECIMAL\(12,4\);\r\n  DECLARE subtotal/);
  assert.match(changed, /THEN\r\n    SET subtotal = subtotal - 0\.25;\r\n    SET `held_partial` = \(subtotal \* 1\.25\);\r\n    RETURN adjustment \+ `held_partial`;/);
  assert.equal(changed.slice(changed.indexOf('  ELSEIF')), source.slice(source.indexOf('  ELSEIF')));
  const elseStart = source.indexOf('    RETURN -1.0000;') + '    RETURN '.length;
  const inElse = prepareRoutineRefactor(source, { start: elseStart, end: elseStart + '-1.0000'.length }, options, 'variable');
  assert.match(edits(source, inElse.plan('else_value')), /ELSE\r\n    SET `else_value` = -1\.0000;\r\n    RETURN `else_value`;/);
  assert.throws(() => prepareRoutineRefactor(source, selection(source, selectedBranchOperand), options, 'parameter'));
  const isolated = functionSource('signed_operand', '(factor * 0) + (4 + 6)');
  const integer = prepareRoutineRefactor(isolated, selection(isolated, '(4 + 6)'), options, 'variable');
  assert.equal(integer.type, 'BIGINT');
  assert.match(edits(isolated, integer.plan('held_number')), /RETURN \(factor \* 0\) \+ `held_number`;/);
  const inline = functionSource('precedence_scope', '(factor * 0) + 4 * 6');
  assert.throws(() => prepareRoutineRefactor(inline, selection(inline, '+ 4'), options, 'variable'), /complete subexpression/);
  const unsafeScale = functionSource('high_scale', '(0.000000000000000000000000000001 * 0.00001) + factor');
  assert.throws(() => prepareRoutineRefactor(unsafeScale, selection(unsafeScale, '0.00001'), options, 'variable'),
    /exact SQL range or precision/);
  const unsafeConditional = functionSource('conditional_expr', 'CASE WHEN factor = 1 THEN (2 + 3) ELSE 0 END');
  assert.throws(() => prepareRoutineRefactor(unsafeConditional, selection(unsafeConditional, '(2 + 3)'), options, 'variable'),
    /exact decimal literals/);
});

test('Introduce Variable keeps each loop evaluation and resolves the innermost BEGIN declarations', () => {
  const source = loopingDecimalFunction('while_values', 'WHILE').replaceAll('\n', '\r\n');
  const plan = prepareRoutineRefactor(source, selection(source, loopOperand), options, 'variable');
  assert.equal(plan.type, 'DECIMAL(12,4)');
  const changed = edits(source, plan.plan('held_value'));
  assert.match(changed, /WHILE idx < steps DO\r\n    BEGIN\r\n      DECLARE `held_value` DECIMAL\(12,4\);\r\n      DECLARE amount DECIMAL\(9,2\) DEFAULT base;/u);
  assert.match(changed, /SET amount = amount \+ idx \* 0\.25;\r\n      SET `held_value` = \(amount \* 1\.25\);\r\n      SET total = total \+ `held_value`;/u);
  assert.equal(changed.slice(0, changed.indexOf('    BEGIN')), source.slice(0, source.indexOf('    BEGIN')));
  assert.equal(changed.slice(changed.indexOf('    END;')), source.slice(source.indexOf('    END;')));
  assert.throws(() => plan.plan('amount'), /unused routine identifier/);
  const plain = loopingDecimalFunction('loop_values', 'LOOP');
  const rewritten = edits(plain, prepareRoutineRefactor(plain, selection(plain, loopOperand), options, 'variable').plan('held_value'));
  assert.match(rewritten, /BEGIN\n  DECLARE `held_value` DECIMAL\(12,4\);\n  DECLARE total/u);
  assert.match(rewritten, /END IF;\n    SET amount = amount \+ 0\.25;\n    SET `held_value` = \(amount \* 1\.25\);\n    SET total = total \+ `held_value`;/u);
  assert.throws(() => prepareRoutineRefactor(source, selection(source, 'idx < steps'), options, 'variable'));
  const handler = source.replace('WHILE idx < steps DO', 'DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN')
    .replace('END WHILE;', 'END;');
  assert.throws(() => prepareRoutineRefactor(handler, selection(handler, loopOperand), options, 'variable'), /inside a routine block/);
});

test('Introduce Variable keeps extracted arithmetic inside the selected procedural CASE arm on every REPEAT pass', () => {
  for (const searched of [false, true]) {
    const source = repeatingCaseFunction('repeat_branch_values', searched).replaceAll('\n', '\r\n');
    const plan = prepareRoutineRefactor(source, selection(source, loopOperand), options, 'variable');
    const changed = edits(source, plan.plan('held_branch'));
    assert.equal(plan.type, 'DECIMAL(12,4)');
    assert.ok(changed.includes('        BEGIN\r\n          DECLARE `held_branch` DECIMAL(12,4);\r\n' +
      '          DECLARE amount DECIMAL(9,2) DEFAULT base;'));
    assert.ok(changed.includes('SET amount = amount + idx * 0.25;\r\n          SET `held_branch` = ' + loopOperand +
      ';\r\n          SET total = total + `held_branch`;\r\n        END;'));
    assert.equal(changed.slice(changed.indexOf('        END;')), source.slice(source.indexOf('        END;')));
    const elseExpression = 'total - 1';
    const elsePlan = prepareRoutineRefactor(source, selection(source, elseExpression), options, 'variable');
    assert.ok(edits(source, elsePlan.plan('held_else')).includes('      ELSE\r\n        SET `held_else` = total - 1;\r\n' +
      '        SET total = `held_else`;\r\n    END CASE;'));
    const header = searched ? 'selector = 1' : 'selector';
    const headerStart = source.indexOf(header, source.indexOf('    CASE'));
    assert.throws(() => prepareRoutineRefactor(source, { start: headerStart, end: headerStart + header.length }, options, 'variable'));
    assert.throws(() => prepareRoutineRefactor(source, selection(source, 'idx >= steps'), options, 'variable'));
  }
  const conditional = repeatingCaseFunction('nested_case_expression').replace('total + ' + loopOperand,
    'CASE WHEN idx = 1 THEN ' + loopOperand + ' ELSE total END');
  assert.throws(() => prepareRoutineRefactor(conditional, selection(conditional, loopOperand), options, 'variable'),
    /exact decimal literals/);
});

test('Introduce Variable binds whole local NULL predicates as a TINYINT in the original statement path', () => {
  const simple = nullPredicateFunction('null_check', false);
  const scoped = nullPredicateFunction('branch_check', true);
  const selected = 'payload IS NULL';
  const alternative = 'payload IS NOT NULL';
  const plan = prepareRoutineRefactor(simple, selection(simple, selected), options, 'variable');
  assert.equal(plan.type, 'TINYINT');
  assert.ok(edits(simple, plan.plan('held_check')).includes('DECLARE `held_check` TINYINT;\n  SET `held_check` = ' + selected +
    ';\n  RETURN `held_check`;'));
  for (const [expression, beginning, ending] of [
    [alternative, '  IF selector = 1 THEN', '    SET answer = `held_check`;'],
    [selected, '  ELSE', '    RETURN `held_check`;']
  ]) {
    const scopedPlan = prepareRoutineRefactor(scoped, selection(scoped, expression), options, 'variable');
    assert.equal(scopedPlan.type, 'TINYINT');
    assert.ok(edits(scoped, scopedPlan.plan('held_check')).includes(beginning + '\n    SET `held_check` = ' + expression + ';\n' + ending));
  }
  for (const expression of ['@payload IS NULL', 'CURRENT_DATE() IS NULL', 'unknown_value IS NULL',
    'payload IS NULL OR selector = 1', 'CAST(payload AS SIGNED) IS NULL']) {
    const unsupported = simple.replace(selected, expression);
    assert.throws(() => prepareRoutineRefactor(unsupported, selection(unsupported, expression), options, 'variable'));
  }
  const partial = scoped.replace(selected, 'NOT (' + selected + ')');
  assert.throws(() => prepareRoutineRefactor(partial, selection(partial, selected), options, 'variable'));
});

test('workspace parameter extraction updates exact CALLs while preserving the unresolved source text', () => {
  const name = 'rocketbrain_fixture.decimal_multi';
  const declaration = { key: 'routine.sql', source: decimalProcedure(name, decimalConstant) };
  const callers = [
    { key: 'caller-one.sql', source: `CALL ${name}(0.25, @first);\r\n` },
    { key: 'caller-two.sql', source: `CALL ${name}(-1.25, @second);\n` },
    { key: 'unknown.sql', source: 'CALL decimal_multi(0.25, @ambiguous);\n' }
  ];
  const plan = prepareWorkspaceRoutineParameter(declaration, selection(declaration.source, decimalConstant), options, callers);
  assert.equal(plan.callCount, 2);
  assert.deepEqual(plan.unresolved.map(item => item.key), ['unknown.sql']);
  const rewritten = plan.plan('held_decimal');
  const apply = file => edits(file.source, rewritten.filter(edit => edit.key === file.key));
  assert.match(apply(declaration), /SET answer = `held_decimal`;/u);
  assert.ok(apply(callers[0]).includes(`CALL ${name}(0.25, @first, 18.75);\r\n`));
  assert.ok(apply(callers[1]).includes(`CALL ${name}(-1.25, @second, 18.75);`));
  assert.equal(apply(callers[2]), callers[2].source);
  const invalid = { key: 'bad.sql', source: `CALL ${name}(1.234, @reported);` };
  assert.throws(() => prepareWorkspaceRoutineParameter(declaration, selection(declaration.source, decimalConstant), options, [invalid]),
    /fits DECIMAL/u);
});

test('Introduce Parameter computes exact DATE and ASCII CONCAT literals for each reviewed caller', () => {
  const name = 'rocketbrain_fixture.constant_input';
  const callers = [
    { key: 'first.sql', source: `CALL ${name}(1, @first);\r\n` },
    { key: 'second.sql', source: `CALL ${name}(2, @second);\n` }
  ];
  for (const [type, expression, expected] of [
    ['DATE', foldedDate, "'2024-02-29'"],
    ['DATE', "DATE_SUB(DATE '2024-02-28', INTERVAL -1 DAY)", "'2024-02-29'"],
    ['DATE', "DATE '2024-02-29'", "'2024-02-29'"],
    ['VARCHAR(24)', foldedText, "'Ada''s data'"]
  ]) {
    const source = constantProcedure(name, type, expression), declaration = { key: 'routine.sql', source };
    const plan = prepareWorkspaceRoutineParameter(declaration, selection(source, expression), options, callers);
    assert.equal(plan.type, type);
    assert.equal(plan.callCount, 2);
    const changes = plan.plan('held_value');
    assert.equal(changes.filter(item => item.text.includes(expected)).length, 2);
    assert.ok(edits(source, changes.filter(item => item.key === declaration.key)).includes('SET answer = `held_value`;'));
  }
  for (const [type, expression] of [
    ['DATE', "DATE_ADD(DATE '2023-02-29', INTERVAL 1 DAY)"],
    ['DATE', "DATE_ADD(DATE '9999-12-31', INTERVAL 1 DAY)"],
    ['DATE', "DATE_ADD(DATE '2024-01-01', INTERVAL 1 MONTH)"],
    ['DATE', "DATE_ADD(CURRENT_DATE, INTERVAL 1 DAY)"],
    ['VARCHAR(4)', foldedText],
    ['VARCHAR(24)', "CONCAT('日本', 'data')"],
    ['VARCHAR(24)', "CONCAT('', 'data')"],
    ['VARCHAR(24)', "CONCAT('a', NULL)"],
    ['VARCHAR(24)', "CONCAT('a\\n', 'data')"]
  ]) {
    const source = constantProcedure(name, type, expression);
    assert.throws(() => prepareWorkspaceRoutineParameter({ key: 'routine.sql', source }, selection(source, expression), options, callers));
  }
});

test('Introduce Parameter computes one independent exact value for each matching typed CALL', () => {
  const name = 'rocketbrain_fixture.dependent_input';
  const declaration = { key: 'routine.sql', source: dependentProcedure(name) };
  const first = { key: 'one.sql', source: `CALL ${name}(2, 1.25, .75, @first);\r\n` };
  const second = { key: 'two.sql', source: `CALL ${name}(-3, 1.20, -0.05, @second);\n` +
    `CALL ${name}(2, NULL, .75, @third);\n` };
  const prepare = (declaration, ...callers) => prepareWorkspaceRoutineParameter(
    declaration, selection(declaration.source, dependentValue), options, callers);
  const plan = prepare(declaration, first, second);
  assert.equal(plan.callerSpecific, true);
  assert.equal(plan.type, 'DECIMAL(25,4)');
  assert.equal(plan.callCount, 3);
  const changes = plan.plan('held_value');
  const apply = doc => edits(doc.source, changes.filter(change => change.key === doc.key));
  assert.match(apply(declaration), /OUT answer DECIMAL\(25,4\), IN `held_value` DECIMAL\(25,4\)/);
  assert.match(apply(declaration), /SET answer = `held_value`;/);
  assert.equal(apply(first), first.source.replace('@first)', '@first, 4.5)'));
  assert.equal(apply(second), second.source.replace('@second)', '@second, -2.45)').replace('@third)', '@third, NULL)'));

  const singleFile = declaration.source + first.source + second.source;
  const local = prepareRoutineRefactor(singleFile, selection(singleFile, dependentValue), options, 'parameter');
  assert.equal(local.callerSpecific, true);
  assert.ok(edits(singleFile, local.plan('held_value')).includes('(-3, 1.20, -0.05, @second, -2.45)'));
  const unqualified = { ...second, source: second.source.replace(name, 'dependent_input') };
  assert.throws(() => prepare(declaration, first, unqualified), /Resolve all possible matching calls/);
  const indirect = { ...second, source: second.source + "EXECUTE IMMEDIATE 'CALL unknown()';\n" };
  assert.throws(() => prepare(declaration, first, indirect), /Resolve all possible matching calls/);
  const nonLiteral = { ...first, source: first.source.replace('(2,', '(1 + 1,') };
  assert.throws(() => prepare(declaration, nonLiteral), /exact INT literal/);
  const beforeWrite = { ...declaration, source: declaration.source.replace('  SET answer', '  SET units = 10;\n  SET answer') };
  assert.throws(() => prepare(beforeWrite, first), /known numeric/);
  const dynamicDefault = { ...declaration, source: declaration.source.replace('DEFAULT 3', 'DEFAULT ABS(-3)') };
  assert.throws(() => prepare(dynamicDefault, first), /known numeric/);
  const inputOutput = { ...declaration, source: declaration.source.replace('IN units', 'INOUT units') };
  assert.throws(() => prepare(inputOutput, first), /known numeric/);
  const lossy = { ...declaration, source: declaration.source.replace('OUT answer DECIMAL(25,4)', 'OUT answer DECIMAL(25,1)') };
  assert.throws(() => prepare(lossy, first, second), /cannot be represented exactly/);
  const maria = { ...options, dialect: 'mariadb', catalog: { database: 'rocketbrain_fixture',
    coverage: { routines: 'loaded' }, routines: [{ type: 'PACKAGE', name: 'rocketbrain_fixture' }] } };
  assert.throws(() => prepareWorkspaceRoutineParameter(
    declaration, selection(declaration.source, dependentValue), maria, [first]), /package.*ambiguous/);
});

test('SQL routine extraction rejects invalid selections, side effects, unresolved callers and unsupported compound scopes', () => {
  for (const selected of ['RAND()', 'external_value + 2', '32 / 2', '9223372036854775807 + 1', '4 /* keep */ + 6']) {
    const source = procedureSource('calculate', selected);
    assert.throws(() => prepareRoutineRefactor(source, selection(source, selected), options, 'variable'));
  }
  const source = procedureSource('calculate', expression);
  assert.throws(() => prepareRoutineRefactor(source, selection(source, '(4 + 6)'), options, 'variable'), /exact SQL range/);
  const nested = source.replace('  SET answer', '  IF factor > 0 THEN\n    SET answer').replace('END//', '  END IF;\nEND//');
  assert.throws(() => prepareRoutineRefactor(nested, selection(nested, expression), options, 'variable'), /exact SQL range/);
  for (const calls of [[], ['CALL other(2, @first);'], ['CALL alternate.calculate(2, @first);'], ['CALL calculate(2);'],
    ['CALL calculate(2, @first);', "EXECUTE IMMEDIATE 'CALL calculate(3, @other)';"]]) {
    const input = procedureSource('calculate', constant, calls);
    assert.throws(() => prepareRoutineRefactor(input, selection(input, constant), options, 'parameter'), /direct CALL|argument count/);
  }
  const dependencies = procedureSource('calculate', expression, ['CALL calculate(2, @first);']);
  assert.throws(() => prepareRoutineRefactor(dependencies, selection(dependencies, expression), options, 'parameter'), /integer literals/);
});

test('Change Signature moves each declaration with its matching CALL argument across modes', () => {
  const source = signatureSource('reorder_proc');
  const prepared = prepareRoutineSignature(source, source.indexOf('reorder_proc'), options);
  assert.deepEqual(prepared.parameters, [
    { name: 'units', mode: 'IN', type: 'INT', unused: false },
    { name: 'answer', mode: 'OUT', type: 'BIGINT', unused: false },
    { name: 'price', mode: 'IN', type: 'BIGINT', unused: false }
  ]);
  assert.deepEqual(prepared.plan(1, 1), []);
  const result = edits(source, prepared.plan(2, 0));
  assert.match(result, /reorder_proc\(IN price BIGINT, IN units INT, OUT answer BIGINT\)/);
  assert.match(result, /CALL reorder_proc\(15, 8, @reordered\);/);
  assert.match(result, /SET answer = units \* 100 \+ price;/);
  const dependent = signatureSource('reorder_proc', 'CALL reorder_proc(@other, @reordered, 15);');
  assert.throws(() => prepareRoutineSignature(dependent, dependent.indexOf('reorder_proc'), options), /integer literals/);
  const comment = signatureSource('reorder_proc', 'CALL reorder_proc(8, @reordered, /* annotation */ 15);');
  assert.throws(() => prepareRoutineSignature(comment, comment.indexOf('reorder_proc'), options), /comments/);
});

const typedSource = (name, args = "'Hi', @reported, @running, '2026-06-01'") => [
  'DELIMITER //', `CREATE PROCEDURE ${name}(IN label_text VARCHAR(40), OUT reported DECIMAL(12,2), INOUT running DECIMAL(12,2), IN spare DATE)`,
  'BEGIN', '  SET running = running + 1.25;', '  SET reported = running + CHAR_LENGTH(label_text);', 'END//', 'DELIMITER ;',
  `CALL ${name}(${args});`, ''
].join('\n');

test('Change Signature can add typed IN, OUT and INOUT slots and remove unused parameters with exact caller edits', () => {
  const name = 'rocketbrain_fixture.typed_proc';
  const source = typedSource(name);
  const plan = prepareRoutineSignature(source, source.indexOf(name), options);
  const moved = edits(source, plan.plan(2, 0));
  assert.match(moved, /\(INOUT running DECIMAL\(12,2\), IN label_text VARCHAR\(40\), OUT reported DECIMAL\(12,2\), IN spare DATE\)/);
  assert.match(moved, /typed_proc\(@running, 'Hi', @reported, '2026-06-01'\);/);
  assert.match(edits(source, plan.remove(3)), /typed_proc\('Hi', @reported, @running\);/);
  assert.throws(() => plan.remove(2), /no references/);
  for (const [mode, type, value] of [['IN', 'VARCHAR(20)', "'a''b'"], ['OUT', 'DECIMAL(10,2)', '@extra_report'],
      ['INOUT', 'INT UNSIGNED', '@extra_counter']]) {
    const result = edits(source, plan.add({ name: 'extra', mode, type, value }));
    assert.ok(result.includes(', ' + mode + ' `extra` ' + type + ')'));
    assert.ok(result.includes("'2026-06-01', " + value + ');'));
  }
  assert.throws(() => plan.add({ name: 'extra', mode: 'OUT', type: 'INT', value: '@RUNNING' }), /new writable/);
  assert.throws(() => plan.add({ name: 'extra', mode: 'INOUT', type: 'INT', value: '12' }), /writable @variable/);
  assert.throws(() => plan.add({ name: 'extra', mode: 'IN', type: 'DECIMAL(4,2)', value: '1.234' }), /fits DECIMAL/);
  assert.throws(() => plan.add({ name: 'extra', mode: 'IN', type: 'DATE', value: "'2026-02-30'" }), /fits DATE/);
  const alias = typedSource(name, "'Hi', @same, @SAME, '2026-06-01'");
  assert.throws(() => prepareRoutineSignature(alias, alias.indexOf(name), options), /distinct OUT and INOUT/);
  const wrongSchema = source.replace('CALL ' + name, 'CALL alternate.typed_proc');
  assert.throws(() => prepareRoutineSignature(wrongSchema, wrongSchema.indexOf(name), options), /direct CALLs to that routine/);
  const empty = 'DELIMITER //\nCREATE PROCEDURE empty_p() BEGIN SELECT 1; END//\nDELIMITER ;\nCALL empty_p();';
  const emptyPlan = prepareRoutineSignature(empty, empty.indexOf('empty_p'), options);
  const adjusted = edits(empty, emptyPlan.add({ name: 'label_value', mode: 'IN', type: 'VARCHAR(4)', value: "'tag'" }));
  assert.match(adjusted, /empty_p\(IN `label_value` VARCHAR\(4\)\)/);
  assert.match(adjusted, /CALL empty_p\('tag'\);/);
});

test('workspace Change Signature edits only checked explicit calls, retaining source formatting and other calls', () => {
  const name = 'rocketbrain_fixture.typed_workspace';
  const qualified = '`rocketbrain_fixture`.`typed_workspace`';
  const declaration = { key: 'definition', source: typedSource(name).split('CALL ')[0] };
  const callerA = { key: 'queries/A.sql', source: 'SET @running = 2.00;\r\n-- keep\r\n' +
    `CALL ${qualified}(\r\n  'abc', @reported, @running, '2026-06-01'\r\n);\r\n` +
    "CALL another_schema.typed_workspace('elsewhere', @r, @s, '2026-06-01');\r\n" };
  const callerB = { key: 'queries/B.sql', source: `CALL ${name}('world', @result, @counter, '2026-06-01');\n` +
    "CALL typed_workspace('ambiguous', @a, @b, '2026-06-01');\n" +
    "PREPARE work FROM 'CALL rocketbrain_fixture.typed_workspace(...)';\n" +
    "SET SESSION sql_mode = 'ANSI_QUOTES';\n" +
    `CALL ${name}('after mode', @r, @s, '2026-06-01');\n` };
  const callerC = { key: 'queries/C.sql', source: 'BEGIN NOT ATOMIC\n  SET @x = 0;\n' +
    `  CALL ${name}('nested', @r, @s, '2026-06-01');\nEND;\n` };
  const offset = declaration.source.indexOf(name);
  const plan = prepareWorkspaceRoutineSignature(declaration, offset, { ...options, dialect: 'mariadb' }, [callerA, callerB, callerC]);
  assert.equal(plan.callCount, 2);
  assert.deepEqual(plan.unresolved.map(item => item.key), [callerB.key, callerB.key, callerB.key, callerC.key]);
  const apply = (doc, changes) => edits(doc.source, changes.filter(edit => edit.key === doc.key));
  const moved = plan.plan(2, 0);
  assert.match(apply(declaration, moved), /INOUT running DECIMAL\(12,2\), IN label_text VARCHAR\(40\), OUT reported/);
  assert.ok(apply(callerA, moved).includes(`CALL ${qualified}(\r\n  @running, 'abc', @reported, '2026-06-01'\r\n)`));
  assert.ok(apply(callerA, moved).includes("CALL another_schema.typed_workspace('elsewhere', @r, @s, '2026-06-01');"));
  assert.ok(apply(callerB, moved).startsWith(`CALL ${name}(@counter, 'world', @result, '2026-06-01');`));
  assert.equal(apply(callerC, moved), callerC.source);
  assert.ok(apply(callerB, plan.remove(3)).includes(`CALL ${name}('world', @result, @counter);`));
  assert.ok(apply(callerB, plan.add({ name: 'new_flag', mode: 'IN', type: 'INT', value: '3' }))
    .includes(`CALL ${name}('world', @result, @counter, '2026-06-01', 3);`));
  const invalid = { ...callerA, source: `CALL ${name}('x', @same, @SAME, '2026-06-01');` };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [invalid]), /distinct OUT and INOUT/);
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [{ ...declaration, key: 'duplicate' }]),
    /Multiple workspace definitions/);
  const unusedOutput = { ...declaration, source: declaration.source.replace('SET reported = running + CHAR_LENGTH(label_text);', 'SET running = running;') };
  assert.throws(() => prepareWorkspaceRoutineSignature(unusedOutput, offset, options, [callerA]).remove(1), /unused IN parameters/);
});

function scalarSignatureSource(name, compact = false) {
  const head = `CREATE FUNCTION ${name}(units INT, price BIGINT, spare DATE) RETURNS BIGINT DETERMINISTIC NO SQL`;
  if (compact) return head + '\nRETURN units * 100 + price;\n';
  return ['DELIMITER //', head,
    'BEGIN', '  RETURN units * 100 + price;', 'END//', 'DELIMITER ;', ''].join('\n');
}

test('workspace Change Signature binds exact function invocations without rewriting procedure or ambiguous references', () => {
  const name = 'rocketbrain_fixture.typed_function';
  const quoted = '`rocketbrain_fixture`.`typed_function`';
  const declaration = { key: 'definition', source: scalarSignatureSource(name) };
  const first = { key: 'queries/first.sql', source: `-- caller\r\nSELECT COALESCE(${quoted}(8, 15, '2026-06-01'), 0);\r\n` +
    `CALL ${name}(7, @result);\r\nSELECT other.typed_function(1, 2, '2026-06-01');\r\n` };
  const second = { key: 'queries/second.sql', source:
    `WITH c AS (SELECT ${name}(6, 12, '2026-06-01') AS amount) SELECT amount FROM c;\n` +
    `SELECT typed_function(1, 2, '2026-06-01');\n` +
    `PREPARE dynamic_example FROM 'SELECT ${name}(3, 4, NULL)';\n` +
    `UPDATE audit_probe SET action_name = ${name}(5, 9, '2026-06-01');\n` };
  const offset = declaration.source.indexOf(name);
  const plan = prepareWorkspaceRoutineSignature(declaration, offset, options, [first, second]);
  assert.equal(plan.type, 'FUNCTION');
  assert.equal(plan.callCount, 2);
  assert.equal(plan.unresolved.length, 3);
  assert.ok(plan.unresolved.every(item => item.key === second.key));
  const apply = (doc, changes) => edits(doc.source, changes.filter(edit => edit.key === doc.key));
  const moved = plan.plan(1, 0);
  assert.match(apply(declaration, moved), /\(price BIGINT, units INT, spare DATE\)/);
  assert.equal(apply(first, moved), first.source.replace(`${quoted}(8, 15`, `${quoted}(15, 8`));
  assert.equal(apply(second, moved), second.source.replace(`${name}(6, 12`, `${name}(12, 6`));
  assert.match(apply(second, plan.remove(2)), /typed_function\(6, 12\)/);
  assert.throws(() => plan.remove(1), /no references/);
  const added = plan.add({ name: 'extra', type: 'DECIMAL(8,2)', value: '12.75', mode: 'IN' });
  assert.match(apply(declaration, added), /spare DATE, `extra` DECIMAL\(8,2\)/);
  assert.match(apply(first, added), /\(8, 15, '2026-06-01', 12.75\)/);
  assert.throws(() => plan.add({ name: 'extra', type: 'INT', value: '@out', mode: 'OUT' }), /standalone function/);
  const computed = { ...first, source: first.source.replace('(8, 15', '(RAND(), 15') };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [computed]), /literal|integer/);
  const onlyAmbiguous = { ...first, source: `SELECT typed_function(8, 15, '2026-06-01');\n` };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [onlyAmbiguous]), /No exact schema-qualified function/);
  const duplicate = { key: 'duplicate', source: declaration.source };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [first, duplicate]), /Multiple workspace definitions/);
  const priorMode = { ...first, source: "SET SESSION sql_mode='ANSI_QUOTES';\n" + first.source };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [priorMode]), /No exact schema-qualified function/);
  const program = { ...first, source: `BEGIN NOT ATOMIC SELECT 1; SELECT ${name}(1,2,NULL); END;\n` };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, options, [program]), /No exact schema-qualified function/);
  const maria = { ...options, dialect: 'mariadb', catalog: { database: 'rocketbrain_fixture',
    coverage: { routines: 'loaded' }, routines: [{ type: 'PACKAGE', name: 'rocketbrain_fixture' }] } };
  assert.throws(() => prepareWorkspaceRoutineSignature(declaration, offset, maria, [first]), /package.*ambiguous/);
  const compact = { ...declaration, source: scalarSignatureSource(name, true) };
  const compactPlan = prepareWorkspaceRoutineSignature(compact, compact.source.indexOf(name), options, [first]);
  assert.match(apply(compact, compactPlan.plan(1, 0)), /\(price BIGINT, units INT, spare DATE\).*\nRETURN units \* 100 \+ price;/);
});

test('a selected invocation finds its unique same-kind declaration and exact workspace call span', () => {
  const name = 'rocketbrain_fixture.same_name';
  const procedure = { key: 'procedure.sql', source: signatureSource(name, '') };
  const fn = { key: 'function.sql', source: scalarSignatureSource(name, true) };
  const procedureCaller = { key: 'call.sql', source: `CALL ${name}(8, @out, 15);\n` };
  const functionCaller = { key: 'select.sql',
    source: `WITH c AS (SELECT COALESCE(${name}(6, 12, NULL), 0) AS amount) SELECT amount FROM c;\n` };
  const files = [procedure, fn, procedureCaller, functionCaller];
  const offset = caller => caller.source.indexOf('same_name') + 2;
  const plan = (caller, sourceFiles = files) => prepareWorkspaceRoutineSignatureFromInvocation(caller, offset(caller), options,
    sourceFiles.filter(file => file !== caller));
  assert.equal(describeRoutineInvocation(procedureCaller.source, offset(procedureCaller), options).kind, 'PROCEDURE');
  assert.equal(describeRoutineInvocation(functionCaller.source, offset(functionCaller), options).kind, 'FUNCTION');
  assert.equal(plan(procedureCaller).callCount, 1);
  assert.deepEqual(new Set(plan(procedureCaller).plan(2, 0).map(change => change.key)), new Set([procedure.key, procedureCaller.key]));
  assert.equal(plan(functionCaller).callCount, 1);
  assert.deepEqual(new Set(plan(functionCaller).plan(1, 0).map(change => change.key)), new Set([fn.key, functionCaller.key]));
  assert.throws(() => plan(procedureCaller, files.filter(file => file !== procedure)), /matching editable routine declaration/);
  assert.throws(() => plan(functionCaller, [...files, { ...fn, key: 'duplicate.sql' }]), /Multiple workspace definitions/);
  const unqualified = { ...procedureCaller, source: procedureCaller.source.replace('rocketbrain_fixture.', '') };
  assert.equal(describeRoutineInvocation(unqualified.source, offset(unqualified), options), undefined);
  const uncertain = { ...functionCaller, source: "SET SESSION sql_mode='ANSI_QUOTES';\n" + functionCaller.source };
  assert.throws(() => plan(uncertain, [fn, procedure, functionCaller]), /selected invocation is ambiguous/);
});

test('Change Signature renames bound IN declarations, reads and writes while keeping positional calls unchanged', () => {
  const name = 'rocketbrain_fixture.rename_inputs';
  const source = signatureSource(name).replace('  SET answer = units * 100 + price;',
    "  DECLARE base INT DEFAULT units;\n  DECLARE memo VARCHAR(12) DEFAULT 'units';\n" +
    '  SET units = units + 1;\n  SET answer = base * 100 + price + units;');
  const plan = prepareRoutineSignature(source, source.indexOf(name), options);
  assert.deepEqual(plan.renameable, [0, 2]);
  const changed = edits(source, plan.rename(0, 'new_units'));
  assert.equal(changed, source.replace('IN units INT', 'IN `new_units` INT').replace('DEFAULT units;', 'DEFAULT `new_units`;')
    .replace('SET units = units + 1;', 'SET `new_units` = `new_units` + 1;').replace('price + units;', 'price + `new_units`;'));
  assert.throws(() => plan.rename(1, 'different_out'), /known scalar routine references/);
  assert.throws(() => plan.rename(0, 'BASE'), /unused routine identifier/);
  const ambiguous = source.replace('SET answer = base * 100 + price + units;', 'SELECT units FROM transaction_probe;');
  assert.deepEqual(prepareRoutineSignature(ambiguous, ambiguous.indexOf(name), options).renameable, []);
  const keyword = source.replace('IN units INT', 'IN `NULL` INT').replaceAll('DEFAULT units;', 'DEFAULT NULL;')
    .replace('SET units = units + 1;', 'SET price = 1;').replace('price + units;', 'price + `NULL`;');
  const keywordPlan = prepareRoutineSignature(keyword, keyword.indexOf(name), options);
  assert.match(edits(keyword, keywordPlan.rename(0, 'renamed_null')), /DECLARE base INT DEFAULT NULL;/);
  assert.match(edits(keyword, keywordPlan.rename(0, 'renamed_null')), /price \+ `renamed_null`;/);
});

test('Introduce Variable and Parameter preserve exact typed scalar literals and same-type local values', () => {
  const string = "'a''b, /* text */'";
  const draft = [
    'DELIMITER //', 'CREATE PROCEDURE messages(OUT reported VARCHAR(24))', 'BEGIN', `  SET reported = ${string};`, 'END//',
    'DELIMITER ;', 'CALL messages(@reported);', ''
  ].join('\n');
  const introduced = prepareRoutineRefactor(draft, selection(draft, string), options, 'parameter');
  assert.equal(introduced.type, 'VARCHAR(24)');
  const parameter = edits(draft, introduced.plan('message_value'));
  assert.match(parameter, /IN `message_value` VARCHAR\(24\)/);
  assert.ok(parameter.includes(`CALL messages(@reported, ${string});`));
  const decimal = '12.50';
  const numeric = functionSource('amount_fn', decimal).replace('RETURNS BIGINT', 'RETURNS DECIMAL(8,2)');
  const local = prepareRoutineRefactor(numeric, selection(numeric, decimal), options, 'variable');
  assert.equal(local.type, 'DECIMAL(8,2)');
  assert.match(edits(numeric, local.plan('amount_value')), /DECLARE `amount_value` DECIMAL\(8,2\);\n  SET `amount_value` = 12\.50;/);
  const field = draft.replace('OUT reported VARCHAR(24)', 'IN source_text VARCHAR(24), OUT reported VARCHAR(24)')
    .replace(string, 'source_text').replace('(@reported)', "('hello', @reported)");
  const rhs = field.indexOf(' = source_text') + 3;
  assert.equal(prepareRoutineRefactor(field, { start: rhs, end: rhs + 'source_text'.length }, options, 'variable').type, 'VARCHAR(24)');
  assert.throws(() => prepareRoutineRefactor(field, { start: rhs, end: rhs + 'source_text'.length }, options, 'parameter'), /literal/);
});

function editorHarness(text, selected, configure) {
  const commands = new Map(), notes = [], forwarded = [], document = {
    languageId: 'sql', isClosed: false, uri: { scheme: 'file' }, version: 1,
    getText: () => text, offsetAt: point => point, positionAt: offset => offset
  };
  const range = selection(text, selected);
  const select = { ...range, active: range.end, isEqual: other => other === select };
  const editor = { document, selection: select, selections: [select], async edit(build) {
    const changes = [];
    build({ replace(area, replacement) { changes.push({ ...area, text: replacement }); } });
    text = edits(text, changes);
    document.version++;
    return true;
  } };
  const app = { document, notes, forwarded, choose: list => list[0], input: () => 'checked' };
  const vscode = {
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, workspace: { isTrusted: true },
    window: { activeTextEditor: editor, showInputBox: options => app.input(options), showQuickPick: (list, options) => app.choose(list, options),
      showInformationMessage: message => notes.push(message), showErrorMessage: message => notes.push(message) },
    commands: {
      registerCommand(command, fn) { commands.set(command, fn); return { dispose() { commands.delete(command); } }; },
      // The context keys of the caret are not commands that a refactoring sends.
      executeCommand: (...args) => args[0] === 'setContext' ? undefined : forwarded.push(args)
    }
  };
  const database = { liveCatalogIdentity: () => ({ connection: 'test', epoch: 1 }) };
  const sqlAnalysis = { virtualActive: () => false, snapshot: () => options,
    prepareRename: () => undefined, catalogTargetAt: () => undefined };
  configure?.({ vscode, app, document });
  const registered = registerSqlRefactorings(vscode, { database, sqlAnalysis });
  return { ...app, app, sqlAnalysis, run: command => commands.get(command)(), close: () => registered.dispose() };
}

test('Refactor This offers only current contextual edits and sends exact existing catalog rename targets to review', async () => {
  const draft = procedureSource('calculate', constant, ['CALL calculate(2, @answer);']);
  const host = editorHarness(draft, constant);
  try {
    host.app.choose = (items, options) => {
      assert.equal(options.title, 'Refactor');
      assert.deepEqual(items.map(item => item.label), ['Introduce Variable…', 'Introduce Parameter…', 'Move File…', 'Copy File…']);
      return items[1];
    };
    assert.equal(await host.run('rocketbrain.sql.refactorThis'), true);
    assert.match(host.document.getText(), /CALL calculate\(2, @answer, -20\)/);
    assert.deepEqual(host.forwarded, []);
  } finally { host.close(); }
  const query = editorHarness('SELECT value_text FROM transaction_probe;', 'value_text');
  try {
    query.sqlAnalysis.catalogTargetAt = () => ({ kind: 'column', database: 'rocketbrain_fixture', table: 'transaction_probe', column: 'value_text' });
    await query.run('rocketbrain.sql.refactorThis');
    const [[command, target]] = query.forwarded;
    assert.equal(command, 'rocketbrain.schema.renameColumn');
    assert.deepEqual(target.table, { name: 'transaction_probe' });
    assert.equal(target.column, 'value_text');
    assert.equal(target.database, 'rocketbrain_fixture');
    target.assertSource();
  } finally { query.close(); }
});

test('local rename route and pending source edits are rechecked before any change', async () => {
  const query = editorHarness('SELECT 1 AS observed;', 'observed');
  try {
    query.sqlAnalysis.prepareRename = () => ({ placeholder: 'observed' });
    await query.run('rocketbrain.sql.refactorThis');
    assert.deepEqual(query.forwarded, [['editor.action.rename']]);
    query.app.choose = items => { query.document.version++; return items[0]; };
    await query.run('rocketbrain.sql.refactorThis');
    assert.match(query.notes[0], /source or database connection changed/);
    assert.equal(query.forwarded.length, 1);
  } finally { query.close(); }
});

test('Change Signature command picks a named parameter and a new position before applying', async () => {
  const source = signatureSource('reorder_proc');
  const host = editorHarness(source, 'reorder_proc');
  try {
    host.app.choose = (items, options) => {
      if (options.title === 'Change Signature · reorder_proc') return items.find(item => item.label === 'price');
      assert.equal(options.title, 'Move price');
      return items.find(item => item.label === 'Position 1');
    };
    assert.equal(await host.run('rocketbrain.sql.changeRoutineSignature'), true);
    assert.match(host.document.getText(), /CALL reorder_proc\(15, 8, @reordered\);/);
  } finally { host.close(); }
});

test('Change Signature walks the typed addition and unused removal commands with reviewed matching CALLs', async () => {
  const src = typedSource('typed_ui');
  const added = editorHarness(src, 'typed_ui');
  try {
    added.app.choose = (items, options) => items.find(item => item.label ===
      (options.title === 'Parameter Mode' ? 'OUT' : 'Add Parameter…'));
    const values = { 'Parameter Name': 'new_report', 'Parameter Type': 'VARCHAR(20)', 'New CALL Argument': '@extra' };
    added.app.input = options => {
      assert.equal(options.validateInput(values[options.title]), undefined);
      return values[options.title];
    };
    assert.equal(await added.run('rocketbrain.sql.changeRoutineSignature'), true);
    assert.match(added.document.getText(), /OUT `new_report` VARCHAR\(20\)/);
    assert.match(added.document.getText(), /CALL typed_ui\('Hi', @reported, @running, '2026-06-01', @extra\);/);
  } finally { added.close(); }
  const removed = editorHarness(src, 'typed_ui');
  try {
    removed.app.choose = (items, options) => items.find(item => item.label ===
      (options.title === 'Remove Unused Parameter' ? 'spare' : 'Remove Unused Parameter…'));
    assert.equal(await removed.run('rocketbrain.sql.changeRoutineSignature'), true);
    assert.match(removed.document.getText(), /CALL typed_ui\('Hi', @reported, @running\);/);
    assert.doesNotMatch(removed.document.getText(), /IN spare DATE/);
  } finally { removed.close(); }
  const name = 'rename_by_key';
  const renamed = editorHarness(signatureSource(name), name);
  try {
    renamed.app.choose = (items, options) => items.find(item => item.label ===
      (options.title === 'Rename IN Parameter' ? 'units' : 'Rename IN Parameter…'));
    renamed.app.input = options => {
      assert.equal(options.title, 'Parameter Name');
      assert.equal(options.validateInput('quantity'), undefined);
      return 'quantity';
    };
    assert.equal(await renamed.run('rocketbrain.sql.changeRoutineSignature'), true);
    assert.match(renamed.document.getText(), /IN `quantity` INT/);
    assert.match(renamed.document.getText(), /SET answer = `quantity` \* 100 \+ price;/);
    assert.match(renamed.document.getText(), /CALL rename_by_key\(8, @reordered, 15\);/);
  } finally { renamed.close(); }
});

test('workspace routine commands compare exact file edits and reject a changed caller before bulk update', async t => {
  const parent = fs.realpathSync(os.tmpdir());
  const folderPath = fs.mkdtempSync(path.join(parent, 'rb-routine-workspace-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(folderPath)), parent);
    fs.rmSync(folderPath, { recursive: true, force: true });
  });
  const uri = fsPath => ({ fsPath, scheme: 'file', toString: () => pathToFileURL(fsPath).href });
  const folder = { uri: uri(folderPath) };
  const name = 'rocketbrain_fixture.work_ui';
  const computed = '(4 + 6) * 3';
  const source = signatureSource(name, '').replace('SET answer = units * 100 + price;',
    `SET answer = ${computed};\n  SET answer = answer + units * 100 + price;`);
  const caller = `CALL ${name}(8, @reviewed, 15);\n`;
  const ambiguous = 'CALL work_ui(5, @other, 12);\n';
  const declarationUri = uri(path.join(folderPath, 'routine.sql'));
  const callerUri = uri(path.join(folderPath, 'caller.sql'));
  const ambiguousUri = uri(path.join(folderPath, 'ambiguous.sql'));
  fs.writeFileSync(declarationUri.fsPath, source);
  fs.writeFileSync(callerUri.fsPath, caller);
  fs.writeFileSync(ambiguousUri.fsPath, ambiguous);
  const bulkUpdates = [], compared = [];

  function mount(stale, operation = 'Signature', fromCaller = false) {
    return editorHarness(fromCaller ? caller : source, operation === 'Signature' ? name : computed, ({ vscode, app, document }) => {
      let provider, sawDiff = false;
      document.uri = fromCaller ? callerUri : declarationUri;
      const open = file => ({ uri: file, languageId: 'sql', isClosed: false, version: 1,
        getText: () => file === callerUri ? caller : file === declarationUri ? source : ambiguous, positionAt: offset => offset });
      vscode.RelativePattern = class {};
      vscode.Uri = { from: uri => uri };
      vscode.WorkspaceEdit = class {
        changes = [];
        replace(uri, range, text) { this.changes.push({ key: uri.toString(), ...range, text }); }
      };
      Object.assign(vscode.workspace, {
        getWorkspaceFolder: () => folder,
        async findFiles() { return [callerUri, declarationUri, ambiguousUri]; },
        async openTextDocument(file) { return open(file); },
        registerTextDocumentContentProvider(_scheme, content) {
          provider = content;
          return { dispose() {} };
        },
        async applyEdit(edit) { bulkUpdates.push(edit.changes); return true; }
      });
      vscode.window.showWarningMessage = (_message, options, confirm) => {
        assert.match(options.detail, /ambiguous\.sql/);
        return confirm;
      };
      vscode.commands.executeCommand = async (command, before, after) => {
        assert.equal(command, 'vscode.diff');
        compared.push([provider.provideTextDocumentContent(before), provider.provideTextDocumentContent(after)]);
      };
      app.choose = (items, options) => {
        if (options.title === 'Change Signature · work_ui') return items.find(item => item.label === 'price');
        if (options.title === 'Move price') return items.find(item => item.label === 'Position 1');
        assert.equal(options.title, 'Review ' + operation + ' · ' + name);
        if (!sawDiff) {
          sawDiff = true;
          return items.find(item => item.label === 'caller.sql');
        }
        if (stale) fs.appendFileSync(callerUri.fsPath, '-- changed after review\n');
        return items.find(item => item.label === 'Apply Source Changes');
      };
      app.input = options => {
        assert.equal(options.title, 'Introduce Parameter');
        assert.equal(options.validateInput('computed_input'), undefined);
        return 'computed_input';
      };
    });
  }

  const initial = mount(false);
  try {
    const applied = await initial.run('rocketbrain.sql.changeRoutineSignature');
    assert.deepEqual(initial.notes, []);
    assert.equal(applied, true);
    assert.deepEqual(compared[0], [caller, `CALL ${name}(15, 8, @reviewed);\n`]);
    assert.equal(bulkUpdates.length, 1);
    const updated = file => edits(fs.readFileSync(file.fsPath, 'utf8'),
      bulkUpdates[0].filter(change => change.key === file.toString()));
    assert.match(updated(declarationUri), /IN price BIGINT, IN units INT, OUT answer BIGINT/);
    assert.equal(updated(callerUri), compared[0][1]);
    assert.equal(updated(ambiguousUri), ambiguous);
  } finally { initial.close(); }
  const parameter = mount(false, 'Parameter');
  try {
    assert.equal(await parameter.run('rocketbrain.sql.introduceRoutineParameter'), true);
    assert.deepEqual(compared[1], [caller, `CALL ${name}(8, @reviewed, 15, 30);\n`]);
    assert.equal(bulkUpdates.length, 2);
    const updated = edits(source, bulkUpdates[1].filter(change => change.key === declarationUri.toString()));
    assert.match(updated, /IN `computed_input` BIGINT/u);
    assert.match(updated, /SET answer = `computed_input`;/u);
  } finally { parameter.close(); }
  const invocation = mount(false, 'Signature', true);
  try {
    assert.equal(await invocation.run('rocketbrain.sql.changeRoutineSignature'), true);
    assert.deepEqual(compared[2], [caller, `CALL ${name}(15, 8, @reviewed);\n`]);
    assert.equal(bulkUpdates.length, 3);
    const updated = edits(source, bulkUpdates[2].filter(change => change.key === declarationUri.toString()));
    assert.match(updated, /IN price BIGINT, IN units INT, OUT answer BIGINT/);
  } finally { invocation.close(); }
  const stale = mount(true);
  try {
    await stale.run('rocketbrain.sql.changeRoutineSignature');
    assert.match(stale.notes[0], /changed on disk/);
    assert.equal(bulkUpdates.length, 3);
  } finally { stale.close(); }
});

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
test('owned server preserves same-named procedure and function results after a workspace signature move, removal and addition',
  { skip: !configPath, timeout: 30000 }, async t => {
    const directory = path.dirname(configPath);
    const owner = JSON.parse(fs.readFileSync(path.join(directory, 'owner.json'), 'utf8'));
    assert.equal(owner.id, path.basename(directory));
    assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.database, 'rocketbrain_fixture');
    const connection = await require('mysql2/promise').createConnection(config);
    t.after(() => connection.end());
    const [[server]] = await connection.query('SELECT VERSION() AS version, @@SESSION.sql_mode AS mode, @@datadir AS datadir, @@port AS port');
    assert.equal(Number(server.port), config.port);
    assert.equal(fs.realpathSync(server.datadir).toLowerCase(), fs.realpathSync(path.join(directory, 'data')).toLowerCase());
    const query = async (sql, parameters) => ({ rows: (await connection.execute({ sql, rowsAsArray: true }, parameters))[0] });
    const observed = { ...options, dialect: server.version.includes('MariaDB') ? 'mariadb' : 'mysql',
      sqlMode: String(server.mode).split(',').filter(Boolean), catalog: await require('../src/db/metadata').readMetadata(query, config.database, 1) };
    const local = 'rb_fn_signature_' + randomBytes(5).toString('hex'), name = config.database + '.' + local;
    const declaration = { key: 'routines/fn.sql', source: scalarSignatureSource(name, true) };
    const first = { key: 'queries/plain.sql', source: `SELECT COALESCE(${name}(8, 15, '2026-07-05'), 0) AS result;\r\n` };
    const second = { key: 'queries/cte.sql', source:
      `WITH values_cte AS (SELECT ${name}(6, 12, NULL) AS result) SELECT result FROM values_cte;\n` };
    const procedure = { key: 'queries/procedure.sql', source: `CALL ${name}(7, @distinct_procedure);\n` };
    const procedureDeclaration = { key: 'routines/procedure.sql',
      source: ['DELIMITER //', `CREATE PROCEDURE ${name}(IN amount INT, OUT result INT)`, 'BEGIN',
        '  DECLARE original INT DEFAULT amount;', '  SET amount = amount + 1;',
        '  SET result = original + amount - original + 999;', 'END//', 'DELIMITER ;', ''].join('\n') };
    const install = async source => {
      const [part] = splitFormatScript(source, observed).statements;
      await connection.query(source.slice(part.start, part.end));
    };
    const values = async ([, a, b, proc]) => {
      const [[firstRow]] = await connection.query(a.source);
      const [[secondRow]] = await connection.query(b.source);
      await connection.query(proc.source);
      const [[{ result }]] = await connection.query('SELECT @distinct_procedure AS result');
      return [firstRow.result, secondRow.result, result].map(String);
    };
    await install(procedureDeclaration.source);
    try {
      let files = [declaration, first, second, procedure];
      await install(declaration.source);
      assert.deepEqual(await values(files), ['815', '612', '1007']);
      for (const transform of [plan => plan.plan(1, 0), plan => plan.remove(2),
        plan => plan.add({ name: 'rounding_value', type: 'DECIMAL(8,2)', mode: 'IN', value: '2.75' })]) {
        const [body, ...callers] = files;
        const [selected, ...others] = callers;
        const plan = prepareWorkspaceRoutineSignatureFromInvocation(selected, selected.source.indexOf(name) + config.database.length + 1,
          observed, [body, procedureDeclaration, ...others]);
        assert.equal(plan.callCount, 2);
        assert.deepEqual(plan.unresolved, []);
        const changes = transform(plan);
        files = files.map(item => ({ ...item, source: edits(item.source, changes.filter(change => change.key === item.key)) }));
        assert.equal(files[3].source, procedure.source);
        await connection.query(`DROP FUNCTION ${name}`);
        await install(files[0].source);
        assert.deepEqual(await values(files), ['815', '612', '1007']);
      }
      const procedurePlan = prepareWorkspaceRoutineSignatureFromInvocation(procedure, procedure.source.indexOf(local), observed,
        [procedureDeclaration, ...files.filter(file => file !== files[3])]);
      assert.equal(procedurePlan.type, 'PROCEDURE');
      assert.equal(procedurePlan.callCount, 1);
      const reorderedProcedure = procedurePlan.plan(1, 0);
      assert.deepEqual(new Set(reorderedProcedure.map(edit => edit.key)), new Set([procedureDeclaration.key, procedure.key]));
      const update = file => ({ ...file, source: edits(file.source, reorderedProcedure.filter(edit => edit.key === file.key)) });
      await connection.query(`DROP PROCEDURE ${name}`);
      let reorderedDeclaration = update(procedureDeclaration), reorderedCaller = update(procedure);
      await install(reorderedDeclaration.source);
      assert.deepEqual(await values([...files.slice(0, 3), reorderedCaller]), ['815', '612', '1007']);
      const renamePlan = prepareWorkspaceRoutineSignatureFromInvocation(reorderedCaller, reorderedCaller.source.indexOf(local),
        observed, [reorderedDeclaration, ...files.slice(0, 3)]);
      const rename = renamePlan.rename(1, 'requested_amount');
      assert.ok(rename.every(edit => edit.key === reorderedDeclaration.key));
      assert.equal(rename.length, 5);
      reorderedDeclaration = { ...reorderedDeclaration, source: edits(reorderedDeclaration.source, rename) };
      await connection.query(`DROP PROCEDURE ${name}`);
      await install(reorderedDeclaration.source);
      assert.deepEqual(await values([...files.slice(0, 3), reorderedCaller]), ['815', '612', '1007']);
      const [functionBody, functionCaller, cteCaller] = files;
      const functionPlan = prepareWorkspaceRoutineSignatureFromInvocation(functionCaller, functionCaller.source.indexOf(local),
        observed, [functionBody, cteCaller, reorderedDeclaration, reorderedCaller]);
      const renameUnits = functionPlan.rename(functionPlan.parameters.findIndex(item => item.name === 'units'), 'requested_units');
      assert.ok(renameUnits.every(edit => edit.key === functionBody.key));
      await connection.query(`DROP FUNCTION ${name}`);
      await install(edits(functionBody.source, renameUnits));
      assert.deepEqual(await values([...files.slice(0, 3), reorderedCaller]), ['815', '612', '1007']);
      t.diagnostic(observed.dialect + ' preserved same-named procedure and function results after IN name changes.');
      t.diagnostic(observed.dialect + ' ' + server.version + ' preserved both typed function results and its separate same-named procedure.');
    } finally {
      await connection.query(`DROP FUNCTION IF EXISTS ${name}`);
      await connection.query(`DROP PROCEDURE IF EXISTS ${name}`);
    }
  });

test('owned engine runs the original and rewritten procedure/function drafts with equivalent results', { skip: !configPath, timeout: 30000 }, async t => {
  const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
  assert.equal(owner.id, path.basename(path.dirname(configPath)));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const mysql = require('mysql2/promise');
  const db = await mysql.createConnection({ ...config, supportBigNumbers: true, bigNumberStrings: true });
  const id = randomBytes(5).toString('hex');
  const observedOptions = { ...options, dialect: owner.kind.includes('MariaDb') ? 'mariadb' : 'mysql' };
  const runScript = async source => {
    for (const part of splitFormatScript(source, observedOptions).statements) await db.query(source.slice(part.start, part.end));
  };
  const evaluate = async expression => {
    const [[row]] = await db.query('SELECT ' + expression + ' AS answer');
    return row.answer === null ? null : String(row.answer);
  };
  try {
    const [[server]] = await db.query('SELECT VERSION() AS version, @@SESSION.sql_mode AS mode, @@datadir AS datadir, @@port AS port');
    assert.equal(Number(server.port), config.port);
    assert.equal(fs.realpathSync(server.datadir).toLowerCase(), fs.realpathSync(path.join(path.dirname(configPath), 'data')).toLowerCase());
    observedOptions.sqlMode = String(server.mode).split(',').filter(Boolean);
    const procedure = 'rb_ref_proc_' + id;
    const source = procedureSource(procedure, expression, [`CALL ${procedure}(6, @baseline);`]);
    await runScript(source);
    const local = edits(source, prepareRoutineRefactor(source, selection(source, expression), observedOptions, 'variable').plan('calculated'))
      .replaceAll(procedure, procedure + '_local').replace('@baseline', '@rewritten');
    await runScript(local);
    assert.equal(await evaluate('@baseline'), '22');
    assert.equal(await evaluate('@rewritten'), '22');

    const fn = 'rb_ref_fn_' + id;
    const selected = '(factor + 2) * 3';
    const stored = functionSource(fn, selected);
    await runScript(stored);
    const changed = edits(stored, prepareRoutineRefactor(stored, selection(stored, selected), observedOptions, 'variable').plan('calculated'))
      .replaceAll(fn, fn + '_local');
    await runScript(changed);
    for (const [input, value] of [['7', '27'], ['-5', '-9'], ['NULL', null]]) {
      assert.equal(await evaluate(`${fn}(${input})`), value);
      assert.equal(await evaluate(`${fn}_local(${input})`), value);
    }

    const branching = 'rb_branch_value_' + id;
    const branchDraft = branchingDecimalFunction(branching);
    const branchPlan = prepareRoutineRefactor(branchDraft, selection(branchDraft, selectedBranchOperand), observedOptions, 'variable');
    assert.equal(branchPlan.type, 'DECIMAL(12,4)');
    const extractedBranch = edits(branchDraft, branchPlan.plan('held_partial')).replaceAll(branching, branching + '_local');
    await runScript(branchDraft);
    await runScript(extractedBranch);
    for (const [inputs, value] of [
      ['1,12.50,0.75', '16.0625'], ['1,-2.50,1.00', '-2.4375'], ['1,NULL,0.75', null],
      ['0,9999999.99,0.75', '0.7500'], ['-1,-9999999.99,2.00', '-1.0000'], ['NULL,NULL,NULL', '-1.0000']
    ]) {
      assert.equal(await evaluate(`${branching}(${inputs})`), value);
      assert.equal(await evaluate(`${branching}_local(${inputs})`), value);
    }
    t.diagnostic(server.version + ' kept exact four-place results, NULLs and skipped IF branches after nested extraction.');

    for (const [loop, expected] of [['WHILE', ['10.4375', '-2.6875', '2.0000', null, '2.0000']],
      ['LOOP', ['9.3750', '-4.0625', '0.0000', null, '0.0000']]]) {
      const loopName = 'rb_loop_value_' + loop.toLowerCase() + '_' + id;
      const draft = loopingDecimalFunction(loopName, loop);
      const plan = prepareRoutineRefactor(draft, selection(draft, loopOperand), observedOptions, 'variable');
      assert.equal(plan.type, 'DECIMAL(12,4)');
      const rewritten = edits(draft, plan.plan('held_value')).replaceAll(loopName, loopName + '_local');
      await runScript(draft);
      await runScript(rewritten);
      const inputs = ['3,2.00', '2,-2.00', '0,NULL', '3,NULL', 'NULL,NULL'];
      for (const [index, input] of inputs.entries()) {
        assert.equal(await evaluate(loopName + '(' + input + ')'), expected[index]);
        assert.equal(await evaluate(loopName + '_local(' + input + ')'), expected[index]);
      }
    }
    t.diagnostic(server.version + ' preserved zero and repeated WHILE/LOOP iterations, shadowed BEGIN locals, and nullable DECIMAL results.');

    for (const searched of [false, true]) {
      const name = 'rb_repeat_case_' + (searched ? 'searched_' : 'simple_') + id;
      const baseline = repeatingCaseFunction(name, searched);
      const target = searched ? 'total - 1' : loopOperand;
      const plan = prepareRoutineRefactor(baseline, selection(baseline, target), observedOptions, 'variable');
      const rewritten = edits(baseline, plan.plan('held_case')).replaceAll(name, name + '_local');
      await runScript(baseline);
      await runScript(rewritten);
      for (const [input, expected] of [['3,1,2.00', '9.3750'], ['0,1,2.00', '2.8125'], ['NULL,1,2.00', '2.8125'],
        ['3,1,NULL', null], ['2,2,NULL', '20.0000'], ['2,NULL,NULL', '-2.0000']]) {
        assert.equal(await evaluate(name + '(' + input + ')'), expected);
        assert.equal(await evaluate(name + '_local(' + input + ')'), expected);
      }
    }
    t.diagnostic(server.version + ' preserved REPEAT minimum iterations, changing values, and selected CASE/ELSE arms including NULL.');

    for (const scoped of [false, true]) {
      const name = 'rb_null_check_' + (scoped ? 'branch_' : 'direct_') + id;
      const baseline = nullPredicateFunction(name, scoped);
      let rewritten = baseline;
      for (const [expression, local] of [['payload IS NULL', 'held_null'],
        ...(scoped ? [['payload IS NOT NULL', 'held_not_null']] : [])]) {
        const plan = prepareRoutineRefactor(rewritten, selection(rewritten, expression), observedOptions, 'variable');
        assert.equal(plan.type, 'TINYINT');
        rewritten = edits(rewritten, plan.plan(local));
      }
      await runScript(baseline);
      await runScript(rewritten.replaceAll(name, name + '_local'));
      for (const [selector, payload, whenNull, whenNotNull] of [
        ['1', 'NULL', '1', '0'], ['1', "''", '0', '1'], ['1', "'0'", '0', '1'],
        ['0', 'NULL', '1', '0'], ['NULL', "'data'", '0', '1']
      ]) {
        const expected = scoped && selector === '1' ? whenNotNull : whenNull;
        const inputs = '(' + selector + ',' + payload + ')';
        assert.equal(await evaluate(name + inputs), expected);
        assert.equal(await evaluate(name + '_local' + inputs), expected);
      }
    }
    t.diagnostic(server.version + ' preserved typed IS NULL and IS NOT NULL for NULL, empty, zero-shaped and ordinary string values.');

    for (const [suffix, type, expression, expected, read] of [
      ['date', 'DATE', foldedDate, '2024-02-29', value => `DATE_FORMAT(${value}, '%Y-%m-%d')`],
      ['text', 'VARCHAR(24)', foldedText, "Ada's data", value => value]
    ]) {
      const name = config.database + '.rb_portable_arg_' + id + '_' + suffix;
      const declaration = { key: 'routine.sql', source: constantProcedure(name, type, expression) };
      const callers = [
        { key: 'one.sql', source: `CALL ${name}(1, @baseline_value);\r\n` },
        { key: 'two.sql', source: `CALL ${name}(2, @second_value);\n` }
      ];
      const plan = prepareWorkspaceRoutineParameter(declaration, selection(declaration.source, expression), observedOptions, callers);
      const changes = plan.plan('held_value');
      const apply = doc => edits(doc.source, changes.filter(change => change.key === doc.key)).replaceAll(name, name + '_local');
      await runScript(declaration.source);
      await runScript(apply(declaration));
      for (const [doc, value] of callers.map((item, index) => [item, index === 0 ? '@baseline_value' : '@second_value'])) {
        await runScript(doc.source);
        assert.equal(await evaluate(read(value)), expected);
        await runScript(apply(doc));
        assert.equal(await evaluate(read(value)), expected);
      }
    }
    t.diagnostic(server.version + ' preserved leap-day and quoted ASCII CONCAT values across two rewritten callers.');

    const dependencyName = config.database + '.rb_dependent_arg_' + id;
    const boundDraft = { key: 'routine.sql', source: dependentProcedure(dependencyName) };
    const typedCallers = [
      { key: 'first.sql', source: `CALL ${dependencyName}(2, 1.25, .75, @bound_a);\r\n` },
      { key: 'second.sql', source: `CALL ${dependencyName}(-3, 1.20, -0.05, @bound_b);\n` +
        `CALL ${dependencyName}(2, NULL, .75, @bound_c);\n` +
        `CALL ${dependencyName}(3, .0001, 0, @bound_d);\n` }
    ];
    const boundQuery = async (sql, parameters) => ({ rows: (await db.execute({ sql, rowsAsArray: true }, parameters))[0] });
    const boundCatalog = await require('../src/db/metadata').readMetadata(boundQuery, config.database, 1);
    const boundPlan = prepareWorkspaceRoutineParameter(boundDraft, selection(boundDraft.source, dependentValue),
      { ...observedOptions, catalog: boundCatalog }, typedCallers);
    assert.equal(boundPlan.callCount, 4);
    const bindingChanges = boundPlan.plan('held_value');
    const rewrite = file => edits(file.source, bindingChanges.filter(change => change.key === file.key))
      .replaceAll(dependencyName, dependencyName + '_local');
    await runScript(boundDraft.source);
    await runScript(rewrite(boundDraft));
    for (const transform of [file => file.source, rewrite]) {
      for (const file of typedCallers) await runScript(transform(file));
      const read = variable => evaluate(`CAST(${variable} AS DECIMAL(25,4))`);
      assert.deepEqual(await Promise.all(['@bound_a', '@bound_b', '@bound_c', '@bound_d'].map(read)),
        ['4.5000', '-2.4500', null, '0.0004']);
    }
    t.diagnostic(server.version + ' reproduced four caller-specific exact values and left each original input intact.');

    const parameter = 'rb_ref_arg_' + id;
    const base = procedureSource(parameter, constant, [`CALL ${parameter}(2, @first);`, `CALL ${parameter}(3, @second);`]);
    await runScript(base);
    const adjusted = edits(base, prepareRoutineRefactor(base, selection(base, constant), observedOptions, 'parameter').plan('input_value'))
      .replaceAll(parameter, parameter + '_changed').replaceAll('@first', '@changed_first').replaceAll('@second', '@changed_second');
    await runScript(adjusted);
    for (const output of ['@first', '@second', '@changed_first', '@changed_second']) assert.equal(await evaluate(output), '-20');
    await db.query(`CALL ${parameter}_changed(2, @different, 41)`);
    assert.equal(await evaluate('@different'), '41');

    const signature = 'rb_ref_order_' + id;
    const ordered = signatureSource(signature);
    await runScript(ordered);
    const matched = prepareRoutineSignature(ordered, ordered.indexOf(signature), observedOptions);
    const rearranged = edits(ordered, matched.plan(2, 0)).replaceAll(signature, signature + '_changed').replace('@reordered', '@changed_order');
    await runScript(rearranged);
    assert.equal(await evaluate('@reordered'), '815');
    assert.equal(await evaluate('@changed_order'), '815');

    const typed = 'rb_typed_' + id;
    const typedDraft = typedSource(typed);
    await db.query('SET @running=4.00');
    await runScript(typedDraft);
    const prepare = source => prepareRoutineSignature(source, source.indexOf(typed), observedOptions);
    let typedEdit = edits(typedDraft, prepare(typedDraft).plan(2, 0));
    typedEdit = edits(typedEdit, prepare(typedEdit).remove(3));
    for (const added of [{ name: 'new_input', mode: 'IN', type: 'DECIMAL(8,2)', value: '10.50' },
      { name: 'new_output', mode: 'OUT', type: 'VARCHAR(20)', value: '@extra_output' },
      { name: 'new_state', mode: 'INOUT', type: 'INT UNSIGNED', value: '@extra_state' }]) {
      typedEdit = edits(typedEdit, prepare(typedEdit).add(added));
    }
    await db.query('SET @running_next=4.00, @extra_output=\'sentinel\', @extra_state=55');
    await runScript(typedEdit.replaceAll(typed, typed + '_changed').replace('@reported', '@reported_next').replace('@running', '@running_next'));
    for (const output of ['@reported', '@reported_next']) assert.equal(await evaluate(`CAST(${output} AS DECIMAL(12,2))`), '7.25');
    for (const output of ['@running', '@running_next']) assert.equal(await evaluate(`CAST(${output} AS DECIMAL(12,2))`), '5.25');
    assert.equal(await evaluate('@extra_state'), '55');
    assert.equal(await evaluate('@extra_output'), null);

    const workspaceName = 'rb_workspace_sig_' + id;
    const qualifiedName = config.database + '.' + workspaceName;
    const declaration = { key: 'routines/definition.sql', source: typedSource(qualifiedName).split('CALL ')[0] };
    const first = { key: 'queries/first.sql', source: "SET @workspace_running = 4.00;\r\n" +
      `CALL ${qualifiedName}('first', @workspace_report, @workspace_running, '2026-06-01');\r\n` };
    const second = { key: 'queries/second.sql', source: "SET @workspace_running = 7.00;\n" +
      `CALL ${qualifiedName}('xy', @workspace_report, @workspace_running, '2026-06-01');\n` };
    async function runCaller(sql) {
      await runScript(sql);
      return Promise.all(['@workspace_running', '@workspace_report'].map(name => evaluate(`CAST(${name} AS DECIMAL(12,2))`)));
    }
    await runScript(declaration.source);
    const expected = [];
    for (const caller of [first, second]) expected.push(await runCaller(caller.source));
    assert.deepEqual(expected, [['5.25', '10.25'], ['8.25', '10.25']]);
    let workspaceFiles = [declaration, first, second];
    for (const change of [
      plan => plan.plan(2, 0),
      plan => plan.remove(3),
      plan => plan.add({ name: 'workspace_flag', mode: 'IN', type: 'INT', value: '77' })
    ]) {
      const [body, ...calls] = workspaceFiles;
      const plan = prepareWorkspaceRoutineSignature(body, body.source.indexOf(qualifiedName), observedOptions, calls);
      assert.equal(plan.callCount, 2);
      const workspaceEdits = change(plan);
      workspaceFiles = workspaceFiles.map(file => ({ ...file,
        source: edits(file.source, workspaceEdits.filter(edit => edit.key === file.key)) }));
    }
    const [rewrittenDefinition, ...rewrittenCallers] = workspaceFiles.map(file =>
      file.source.replaceAll(workspaceName, workspaceName + '_changed'));
    await runScript(rewrittenDefinition);
    for (const [index, sql] of rewrittenCallers.entries()) assert.deepEqual(await runCaller(sql), expected[index]);

    const stringProc = 'rb_typed_text_' + id;
    const literal = "'a''b, /* text */'";
    const textSource = [
      'DELIMITER //', `CREATE PROCEDURE ${stringProc}(OUT answer VARCHAR(24))`, 'BEGIN', `  SET answer = ${literal};`,
      'END//', 'DELIMITER ;', `CALL ${stringProc}(@typed_text);`
    ].join('\n');
    await runScript(textSource);
    const typedParameter = edits(textSource, prepareRoutineRefactor(textSource, selection(textSource, literal), observedOptions, 'parameter')
      .plan('checked_text')).replaceAll(stringProc, stringProc + '_changed').replace('@typed_text', '@typed_text_changed');
    await runScript(typedParameter);
    assert.equal(await evaluate('@typed_text'), "a'b, /* text */");
    assert.equal(await evaluate('@typed_text_changed'), "a'b, /* text */");

    const decimalFn = 'rb_typed_decimal_' + id;
    const decimalSource = functionSource(decimalFn, '12.50').replace('RETURNS BIGINT', 'RETURNS DECIMAL(8,2)');
    await runScript(decimalSource);
    const typedLocal = edits(decimalSource, prepareRoutineRefactor(decimalSource, selection(decimalSource, '12.50'), observedOptions, 'variable')
      .plan('held_amount')).replaceAll(decimalFn, decimalFn + '_changed');
    await runScript(typedLocal);
    assert.equal(await evaluate(`${decimalFn}(1)`), '12.50');
    assert.equal(await evaluate(`${decimalFn}_changed(1)`), '12.50');

    const computedFn = 'rb_dec_computed_' + id;
    const computed = decimalFunction(computedFn);
    const localPlan = prepareRoutineRefactor(computed, selection(computed, decimalComputation), observedOptions, 'variable');
    await runScript(computed);
    await runScript(edits(computed, localPlan.plan('captured_result')).replaceAll(computedFn, computedFn + '_changed'));
    for (const [input, result] of [['5.00,1.66', '8.22'], ['-4.30,0.10', '-4.96'], ['NULL,1.66', null]]) {
      assert.equal(await evaluate(`${computedFn}(${input})`), result);
      assert.equal(await evaluate(`${computedFn}_changed(${input})`), result);
    }

    const computedProcedure = 'rb_dec_parameter_' + id;
    const qualifiedProcedure = config.database + '.' + computedProcedure;
    const definition = { key: 'routines/computed.sql', source: decimalProcedure(qualifiedProcedure, decimalConstant) };
    const callerFiles = [
      { key: 'callers/first.sql', source: `CALL ${qualifiedProcedure}(0.25, @computed_parameter);\r\n` },
      { key: 'callers/second.sql', source: `CALL ${qualifiedProcedure}(-1.25, @computed_parameter);\n` }
    ];
    const parameterPlan = prepareWorkspaceRoutineParameter(definition, selection(definition.source, decimalConstant),
      observedOptions, callerFiles);
    assert.equal(parameterPlan.callCount, 2);
    const parameterMutations = parameterPlan.plan('captured_input');
    const rewriteParameter = file => edits(file.source, parameterMutations.filter(change => change.key === file.key))
      .replaceAll(computedProcedure, computedProcedure + '_changed');
    await runScript(definition.source);
    await runScript(rewriteParameter(definition));
    for (const [index, callerFile] of callerFiles.entries()) {
      const expected = ['19.00', '17.50'][index];
      await runScript(callerFile.source);
      assert.equal(await evaluate('CAST(@computed_parameter AS DECIMAL(12,2))'), expected);
      await runScript(rewriteParameter(callerFile));
      assert.equal(await evaluate('CAST(@computed_parameter AS DECIMAL(12,2))'), expected);
    }

    const wide = 'rb_wide_decimal_' + id;
    const precise = '9007199254740993.01 + 0.01';
    const wideDraft = decimalProcedure(wide, precise, [`CALL ${wide}(0.25, @wide_decimal);`])
      .replaceAll('DECIMAL(12,2)', 'DECIMAL(22,2)');
    const precisePlan = prepareRoutineRefactor(wideDraft, selection(wideDraft, precise), observedOptions, 'parameter');
    const wideEdit = edits(wideDraft, precisePlan.plan('precise_value')).replaceAll(wide, wide + '_changed');
    assert.match(wideEdit, /9007199254740993\.02\);/u);
    for (const draft of [wideDraft, wideEdit]) {
      await runScript(draft);
      assert.equal(await evaluate('CAST(@wide_decimal AS DECIMAL(22,2))'), '9007199254740993.27');
    }
    t.diagnostic(server.version + ' preserved computed DECIMAL locals, two workspace callers, and exact digits beyond JavaScript safe integers.');
  } finally { await db.end(); }
});
