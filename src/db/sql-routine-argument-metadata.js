'use strict';

const maxParameters = 32;
const identifier = value => typeof value === 'string' && /^[^\u0000-\u001f\u007f]{1,64}$/u.test(value);
const oracleMode = mode => typeof mode === 'string' && mode.split(',').includes('ORACLE');

async function readRoutineArgumentTypes(query, target) {
  if (!identifier(target?.schema) || !identifier(target.name) ||
      !['PROCEDURE', 'FUNCTION'].includes(target.kind)) return;
  const { rows } = await query('SELECT r.ROUTINE_NAME, r.SQL_MODE, @@SESSION.sql_mode, ' +
    'p.ORDINAL_POSITION, p.PARAMETER_NAME, p.PARAMETER_MODE, p.DTD_IDENTIFIER ' +
    'FROM information_schema.ROUTINES r LEFT JOIN information_schema.PARAMETERS p ' +
    'ON BINARY p.SPECIFIC_SCHEMA=BINARY r.ROUTINE_SCHEMA AND BINARY p.SPECIFIC_NAME=BINARY r.SPECIFIC_NAME ' +
    'AND p.ROUTINE_TYPE=r.ROUTINE_TYPE WHERE BINARY r.ROUTINE_SCHEMA=BINARY ? ' +
    'AND BINARY r.ROUTINE_SCHEMA=BINARY DATABASE() AND BINARY r.ROUTINE_NAME=BINARY ? AND r.ROUTINE_TYPE=? ' +
    'ORDER BY p.ORDINAL_POSITION LIMIT ' + (maxParameters + 2), [target.schema, target.name, target.kind]);
  if (!rows.length || rows.some(([name, declaredMode, sessionMode]) => name !== target.name ||
      typeof declaredMode !== 'string' || typeof sessionMode !== 'string' ||
      oracleMode(declaredMode) || oracleMode(sessionMode))) return;
  if (rows.length === 1 && rows[0][3] == null) return;
  const first = target.kind === 'FUNCTION' ? 1 : 0;
  if (first && (Number(rows[0][3]) !== 0 || rows[0][4] != null || rows[0][5] != null)) return;
  const args = rows.slice(first);
  if (args.length > maxParameters || args.some(([, , , ordinal, name, mode, type], index) =>
    ordinal == null || Number(ordinal) !== index + 1 || !identifier(name) ||
    !['IN', 'OUT', 'INOUT'].includes(mode) || typeof type !== 'string' || !type || type.length > 4096)) return;
  return args.map(([, , , ordinal, name, mode, type]) => ({ ordinal: Number(ordinal), name, mode, type }));
}

module.exports = { readRoutineArgumentTypes };
