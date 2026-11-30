'use strict';

// Oracle Probe JDBC worker boundary. The worker resolves an approved profile at
// the given revision and leases a fresh non-pooled JDBC connection per role.
// https://docs.oracle.com/en/database/oracle/oracle-database/26/arpls/DBMS_DEBUG.html
// https://docs.oracle.com/en/database/oracle/oracle-database/26/jjdbc/JDBC-getting-started.html
// https://docs.oracle.com/en/database/oracle/oracle-database/26/jajdb/oracle/jdbc/OracleConnection.html#abort()

/** @typedef {{id: string, revision: string, service: string, container: string,
 *             database: string, owner: string}} OracleOrigin */
/** @typedef {{dialect: 'oracle', service: string, container: string, database: string,
 *             instance: string, user: string, session: string}} OracleIdentity */
/** @typedef {{owner: string, name: string, type: 'PROCEDURE'|'FUNCTION'|'PACKAGE BODY'}} Routine */
/** @typedef {Routine & {sourceHash: string, entry?: string, specHash?: string,
 *                       sequence?: ReadonlyArray<{entry: string, count: number}>}} VersionedRoutine */
/** @typedef {{type: 'VARCHAR2'|'NUMBER', value: string|null}} ScalarBind */
/** @typedef {{signal: AbortSignal, timeoutMs: number}} Deadline */
/** @typedef {'error_timeout'|'error_communication'|'error_no_debug_info'|'error_bad_handle'|
 *             'error_illegal_line'|'error_no_such_breakpt'|'error_idle_breakpt'|'error_stale_breakpt'|
 *             'error_nullvalue'|'error_no_such_object'|'error_bogus_frame'|'error_unknown_type'|
 *             'error_indexed_table'|'unknown'} ProbeFailure */
/** @typedef {{status: 'success'|ProbeFailure}} ProbeStatus */
/** @typedef {{status: 'success', reason: string, terminated: boolean, line?: number,
 *             stackDepth?: number, breakpointId?: number, program?: (Routine & {dblink?: string|null})}} RuntimeInfo */

/**
 * All Probe calls use fixed PL/SQL blocks, Oracle's symbolic constants and bound
 * scalar values. The worker unpacks PL/SQL RECORDs into scalar out parameters.
 * `inspectSource` hashes the raw, line-ordered ALL_SOURCE rows as UTF-8 with their
 * original line terminators, and reads ALL_PLSQL_OBJECT_SETTINGS.PLSQL_DEBUG.
 * `prepareRoutine` rechecks this revision, prepares a qualified invocation
 * verified by the worker, and binds all arguments. After DEBUG_ON, callRoutine
 * executes only that prepared invocation. Connection approval, explicit launch
 * and JDBC autocommit=false are prerequisites on every launch.
 * Rollback covers pending changes only. A routine can commit its own changes.
 * Closing an Oracle JDBC connection with unresolved DML can implicitly commit.
 * Use normal close only after acknowledged rollback. On uncertain state call
 * the leased OracleConnection.abort() to disconnect before closing locally.
 * cancel/abort must be callable independently of a blocked JDBC statement.
 * A failed connection open must dispose any resources it created using those
 * same rules. Never hand an unresolved transaction back to a pool.
 * No operation takes caller-supplied SQL, PL/SQL or a target session ID to attach.
 * @typedef {object} TargetLease
 * @property {OracleIdentity} identity
 * @property {(routine: VersionedRoutine, args: ReadonlyArray<ScalarBind>, deadline: Deadline) => Promise<void>} prepareRoutine
 * @property {(deadline: Deadline) => Promise<string>} initialize Calls INITIALIZE(NULL).
 * @property {(seconds: number, deadline: Deadline) => Promise<void>} configureTimeout SET_TIMEOUT and abort_on_timeout.
 * @property {(deadline: Deadline) => Promise<void>} arm Calls DEBUG_ON(immediate => FALSE).
 * @property {(deadline: Deadline) => Promise<ScalarBind|null>} callRoutine
 * @property {(deadline: Deadline) => Promise<void>} cancelRoutine Cancels this lease's invocation only.
 * @property {(deadline: Deadline) => Promise<void>} rollback
 * @property {(deadline: Deadline) => Promise<void>} abort Aborts this lease's physical Oracle JDBC connection only.
 * @property {(deadline: Deadline) => Promise<void>} close
 */
/**
 * @typedef {object} ControllerLease
 * @property {OracleIdentity} identity
 * @property {(routine: Routine, deadline: Deadline) => Promise<{sourceHash: string, specHash?: string, debuggable: boolean}|null>} inspectSource
 * @property {(routine: Routine, deadline: Deadline) => Promise<{sourceHash: string, specHash?: string, debuggable: boolean, source: string}|null>} inspectCallee
 * @property {(routine: VersionedRoutine, line: number, deadline: Deadline) => Promise<Array<{name: string, type: string, column: number,
 *             first: number, definitionColumn: number, last: number, signature: string}>>} packageStepTargets Reads compiled Oracle PL/Scope metadata.
 * @property {(seconds: number, deadline: Deadline) => Promise<void>} configureTimeout Calls SET_TIMEOUT.
 * @property {(serverId: string, deadline: Deadline) => Promise<void>} attach Calls ATTACH_SESSION with the new target's opaque ID.
 * @property {(deadline: Deadline) => Promise<boolean>} targetRunning Confirms a previously invoked target is still running.
 * @property {(deadline: Deadline) => Promise<RuntimeInfo|ProbeStatus>} synchronize Requests line, depth and breakpoint info.
 * @property {(flag: 'none'|'break_next_line'|'break_any_call'|'break_any_return'|'abort_execution',
 *             deadline: Deadline) => Promise<RuntimeInfo|ProbeStatus>} advance CONTINUE with the same requested info as SYNCHRONIZE, 'none' is zero.
 * @property {(routine: Routine, deadline: Deadline) => Promise<ProbeStatus & {bits?: Uint8Array}>} lineMap Uses GET_LINE_MAP with the exact source namespace.
 * @property {(routine: Routine, line: number, deadline: Deadline) => Promise<ProbeStatus & {id?: number}>} setBreakpoint Uses an exact line, fuzzy=0, iterations=0.
 * @property {(id: number, deadline: Deadline) => Promise<ProbeStatus>} deleteBreakpoint
 * @property {(id: number, enabled: boolean, deadline: Deadline) => Promise<ProbeStatus>} setBreakpointEnabled Uses the session's Oracle Probe breakpoint number.
 * @property {(name: string, frame: number, deadline: Deadline) => Promise<ProbeStatus & {value?: string}>} getValue Uses GET_VALUE with a scalar or single record field and NULL format.
 * @property {(name: string, frame: number, deadline: Deadline) => Promise<ProbeStatus & {value?: string}>} getDateValue Uses GET_VALUE with a fixed date format.
 * @property {(instructions: Array<[string, string|null]>, deadline: Deadline) =>
 *   Promise<{kind: 'value'|'null', type: string, value?: string}>} evaluateScalarExpression Uses only fixed operations and typed binds.
 * @property {(deadline: Deadline) => Promise<void>} detach
 * @property {(deadline: Deadline) => Promise<void>} rollback
 * @property {(deadline: Deadline) => Promise<void>} abort Aborts this lease's physical Oracle JDBC connection only.
 * @property {(deadline: Deadline) => Promise<void>} close
 */
/**
 * @typedef {object} OracleProbeJdbcTransport
 * @property {(origin: OracleOrigin, deadline: Deadline) => Promise<TargetLease>} openTarget
 * @property {(origin: OracleOrigin, deadline: Deadline) => Promise<ControllerLease>} openController
 */

const identifierText = '[A-Z][A-Z0-9_$#]{0,29}';
const identifier = new RegExp('^' + identifierText + '$', 'u');
const valueReference = new RegExp('^' + identifierText + '(?:\\.' + identifierText + ')?$', 'u');
const sourceHash = /^[\da-f]{64}$/;
const plainString = (value, max = 256) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);

class OracleProbeError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'OracleProbeError';
    this.code = code;
  }
}

function approvedOrigin(input) {
  const { id, revision, service, container, database, owner } = input || {};
  if (![id, revision, service, container, database].every(value => plainString(value)) || typeof owner !== 'string' || !identifier.test(owner)) {
    throw new OracleProbeError('invalid-origin', 'Oracle debugging requires an approved profile revision, service, container, database and login owner.');
  }
  return Object.freeze({ id, revision, service, container, database, owner });
}

function ownedRoutine(input, owner) {
  const { name, type, sourceHash: revision, entry, specHash, sequence } = input || {};
  const packaged = type === 'PACKAGE BODY';
  if (input?.owner !== owner || typeof name !== 'string' || !identifier.test(name) ||
      !['PROCEDURE', 'FUNCTION', 'PACKAGE BODY'].includes(type) || typeof revision !== 'string' || !sourceHash.test(revision) ||
      (packaged ? typeof entry !== 'string' || !identifier.test(entry) || typeof specHash !== 'string' || !sourceHash.test(specHash) :
        entry !== undefined || specHash !== undefined)) {
    throw new OracleProbeError('invalid-routine', 'Choose a versioned Oracle routine owned by the selected profile login.');
  }
  let calls;
  if (sequence !== undefined) {
    if (!packaged || !Array.isArray(sequence) || sequence.length < 2 || sequence.length > 4 ||
        sequence[0]?.entry !== entry || Array.from(sequence).some(call => !call || typeof call.entry !== 'string' ||
          !identifier.test(call.entry) || !Number.isInteger(call.count) || call.count < 0 || call.count > 64) ||
        sequence.reduce((total, call) => total + call.count, 0) > 64) {
      throw new OracleProbeError('invalid-routine', 'Choose two to four procedures in the same owned Oracle package and up to 64 total scalar inputs.');
    }
    calls = Object.freeze(sequence.map(call => Object.freeze({ entry: call.entry, count: call.count })));
  }
  return Object.freeze({ owner, name, type, sourceHash: revision, ...(packaged && { entry, specHash }), ...(calls && { sequence: calls }) });
}

function validateIdentity(identity, origin) {
  if (identity?.dialect !== 'oracle' || identity.service !== origin.service || identity.container !== origin.container ||
      identity.database !== origin.database || identity.user !== origin.owner || !plainString(identity.instance) || !plainString(identity.session)) {
    throw new OracleProbeError('identity-mismatch', 'The JDBC session did not match the approved Oracle service, container, database and login.');
  }
  return { instance: identity.instance, session: identity.session };
}

function scalarBind(value) {
  const type = value?.type;
  const scalar = value?.value;
  const valid = scalar === null || (typeof scalar === 'string' && (type === 'VARCHAR2'
    ? Buffer.byteLength(scalar, 'utf8') <= 32767
    : scalar.length <= 128 && /^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d{1,3})?$/.test(scalar)));
  if (!['VARCHAR2', 'NUMBER'].includes(type) || !valid) {
    throw new OracleProbeError('invalid-bind', 'Oracle debugging accepts typed VARCHAR2 and NUMBER scalars, including NULL.');
  }
  return Object.freeze({ type, value: scalar });
}

function breakpointLine(line, bits) {
  return Number.isInteger(line) && line > 0 && line < bits.length * 8 && Boolean(bits[Math.floor(line / 8)] & (1 << (line % 8)));
}

module.exports = { OracleProbeError, approvedOrigin, ownedRoutine, validateIdentity, scalarBind, breakpointLine, identifier, valueReference, plainString };
