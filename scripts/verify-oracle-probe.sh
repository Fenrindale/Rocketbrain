#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

cd "$(dirname "$0")/.."
if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  printf '%s\n' 'Use the x86-64 Linux Oracle Probe verification runner.' >&2
  exit 1
fi
: "${JAVA_HOME:?Set JAVA_HOME to the managed JDK 25}"
# Oracle Free is used unmodified for internal testing on the ephemeral runner.
# https://www.oracle.com/downloads/licenses/oracle-free-license.html
# https://container-registry.oracle.com/ords/ocr/ba/database/free
image='container-registry.oracle.com/database/free@sha256:0f2792015eec52d167244eddfba8ab2e333bbf76a824a5615d2095f84a2b1740'
driver_sha='2ba32dbf0a3a51f5690416c1225f26a5f9c190589bf9a23c8c1b54b9aaef167e'
driver_path='com/oracle/database/jdbc/ojdbc17/23.26.4.0.0/ojdbc17-23.26.4.0.0.jar'
fixture_id="probe-$(openssl rand -hex 12)"
container="rocketbrain-oracle-$fixture_id"
label='org.rocketbrain.oracle-probe-fixture'
fixture_user='RB_PROBE_TEST'
admin_password="Rb_$(openssl rand -hex 16)_B9"
fixture_password="Rf_$(openssl rand -hex 16)_F9"
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  printf '::add-mask::%s\n' "$admin_password" "$fixture_password"
fi
scratch=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/rocketbrain-oracle-probe.XXXXXXXX")
driver="$scratch/ojdbc17.jar"
descriptor="$scratch/fixture.json"

owned() {
  [[ $(docker inspect --format "{{index .Config.Labels \"$label\"}}" "$container" 2>/dev/null) == "$fixture_id" ]]
}

cleanup() {
  local status=$?
  trap - EXIT
  if owned; then
    if (( status != 0 )); then
      docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container" >&2 || true
      docker logs --tail 45 "$container" >&2 || true
    fi
    docker rm --force --volumes "$container" >/dev/null || status=1
  fi
  rm -f -- "$descriptor" "$driver"
  rmdir -- "$scratch" || status=1
  exit "$status"
}
trap cleanup EXIT

download_driver() {
  curl --fail --silent --show-error --retry 1 --max-time 120 --proto '=https' "$1/$driver_path" --output "$driver"
}
# Both Maven Central and the published mirror must match the pinned Oracle JAR digest.
download_driver 'https://repo.maven.apache.org/maven2' || download_driver 'https://maven-central.storage-download.googleapis.com/maven2'
printf '%s  %s\n' "$driver_sha" "$driver" | sha256sum --check --status
docker pull --platform linux/amd64 "$image"
ORACLE_PWD="$admin_password" docker run --detach --name "$container" --label "$label=$fixture_id" \
  --platform linux/amd64 --env ORACLE_PWD --publish 127.0.0.1::1521 "$image" >/dev/null
unset admin_password
owned

for attempt in $(seq 1 120); do
  status=$(docker inspect --format '{{.State.Status}}' "$container")
  health=$(docker inspect --format '{{.State.Health.Status}}' "$container")
  [[ $status == running ]] || { printf 'Oracle container is %s\n' "$status" >&2; exit 1; }
  [[ $health != healthy ]] || break
  sleep 5
done
[[ $health == healthy ]] || { printf '%s\n' 'Oracle Database Free was not ready within 10 minutes.' >&2; exit 1; }

{
  cat <<SQL
WHENEVER OSERROR EXIT 1
WHENEVER SQLERROR EXIT SQL.SQLCODE
ALTER SESSION SET CONTAINER = FREEPDB1;
CREATE USER $fixture_user IDENTIFIED BY "$fixture_password" DEFAULT TABLESPACE USERS QUOTA 8M ON USERS;
GRANT CREATE SESSION, DEBUG CONNECT SESSION TO $fixture_user;
GRANT EXECUTE ON SYS.DBMS_DEBUG TO $fixture_user;
SQL
  cat test/fixtures/oracle-probe-runtime.sql
  printf '\nEXIT SUCCESS\n'
} | docker exec --interactive --user oracle "$container" sqlplus -L -s / as sysdba

query() {
  {
    cat <<SQL
WHENEVER OSERROR EXIT 1
WHENEVER SQLERROR EXIT SQL.SQLCODE
CONNECT $fixture_user/"$fixture_password"@//127.0.0.1:1521/FREEPDB1
SET HEADING OFF
SET FEEDBACK OFF
SET VERIFY OFF
SET PAGESIZE 0
SET LINESIZE 500
SET TRIMOUT ON
SQL
    printf '%s\nEXIT SUCCESS\n' "$1"
  } | docker exec --interactive --user oracle "$container" sqlplus -L -s /nolog
}

context=$(query "SELECT 'RB_PROBE_CONTEXT:' || SYS_CONTEXT('USERENV','SERVICE_NAME') || '|' || SYS_CONTEXT('USERENV','CON_NAME') || '|' || SYS_CONTEXT('USERENV','DB_UNIQUE_NAME') FROM SYS.DUAL;")
witness=$(printf '%s\n' "$context" | tr -d '\r' | grep '^RB_PROBE_CONTEXT:')
IFS='|' read -r service pdb database <<< "${witness#RB_PROBE_CONTEXT:}"
[[ $pdb == 'FREEPDB1' && $service =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$ && $database =~ ^[A-Za-z0-9._-]+$ ]]
listener=$(docker port "$container" 1521/tcp)
[[ $listener =~ ^127\.0\.0\.1:([0-9]{1,5})$ ]]
fixture_port=${BASH_REMATCH[1]}

RB_FIXTURE_USER="$fixture_user" RB_FIXTURE_PASSWORD="$fixture_password" RB_FIXTURE_PORT="$fixture_port" \
RB_FIXTURE_ID="$fixture_id" RB_FIXTURE_SERVICE="$service" RB_FIXTURE_PDB="$pdb" RB_FIXTURE_DATABASE="$database" \
RB_FIXTURE_DRIVER="$driver" RB_FIXTURE_DRIVER_DIGEST="$driver_sha" RB_FIXTURE_DESCRIPTOR="$descriptor" node <<'JS'
const { writeFileSync } = require('node:fs');
const env = process.env;
const origin = { id: env.RB_FIXTURE_ID, revision: '1', service: env.RB_FIXTURE_SERVICE, container: env.RB_FIXTURE_PDB,
  database: env.RB_FIXTURE_DATABASE, owner: env.RB_FIXTURE_USER };
const profile = { id: origin.id, revision: origin.revision, service: origin.service, host: '127.0.0.1', port: Number(env.RB_FIXTURE_PORT),
  user: origin.owner, password: env.RB_FIXTURE_PASSWORD, javaHome: env.JAVA_HOME,
  driver: { jar: env.RB_FIXTURE_DRIVER, sha256: env.RB_FIXTURE_DRIVER_DIGEST } };
writeFileSync(env.RB_FIXTURE_DESCRIPTOR, JSON.stringify({ kind: 'RocketbrainOwnedOracleFreeProbeFixture-v1', origin, profile }), { mode: 0o600, flag: 'wx' });
JS

ROCKETBRAIN_ORACLE_PROBE_FIXTURE="$descriptor" node --test test/oracle-probe-live.test.js
rollback=$(query "SELECT 'RB_PROBE_ROLLBACK:' || COUNT(*) FROM RB_PROBE_EVENTS;")
printf '%s\n' "$rollback" | tr -d '\r' | grep -Fx 'RB_PROBE_ROLLBACK:0'

if [[ -n ${ROCKETBRAIN_ORACLE_PROBE_REPORT:-} ]]; then
  RB_PROBE_IMAGE="$image" RB_PROBE_DRIVER="$driver_sha" node <<'JS'
const { writeFileSync } = require('node:fs');
const env = process.env;
writeFileSync(env.ROCKETBRAIN_ORACLE_PROBE_REPORT, JSON.stringify({
  image: env.RB_PROBE_IMAGE, driverSha256: env.RB_PROBE_DRIVER, commit: env.GITHUB_SHA ?? null,
  breakpoint: 7, stepOver: 8, scalarBefore: 7, scalarAfter: 21, returnValue: 21, remainingRows: 0,
  stepInto: { plainLine: 7, nestedRoutine: 'RB_PROBE_HELPER' },
  forcedStepOver: { independentNestedBreakpoint: 7, stoppedAtCallerLine: 8, restoredBreakpoint: 10 },
  forcedRunToCursor: { privateTarget: 8, retainedTarget: 9, restoredBreakpoint: 10 },
  userOneShotBreakpoint: { consumedLine: 7, survivingParallelLine: 7, survivingOrdinaryLine: 10, removedBeforeHit: 8 },
  runToCursor: { interruptedAt: 7, clearedPrivateTarget: 8, retainedBreakpoint: 10 },
  smartStepInto: { callerLine: 6, callerBreakpointRestored: true, separateBreakpoint: 7,
    choices: ['RB_PROBE_FIRST', 'RB_PROBE_SECOND'], selectedDirectCallee: 'RB_PROBE_SECOND' },
  forceStepInto: { callerLine: 6, regularFilteredStop: 7, forcedDirectCallee: 'RB_PROBE_FIRST' },
  lateAttach: { invokedBeforeController: true, nativeTargetRunning: true, breakpoint: 7, expiredTargetClosed: true },
  scalarExpressions: { breakpoint: 8, arithmetic: '7.5', exactInteger: '9007199254740994', concatenation: '007 :end',
    comparison: 'TRUE', nullComparison: true, shortCircuitCase: '6.25', fixtureValueUnchanged: '1.25' },
  breakpointProperties: { condition: 'v_index >= 2', passCount: 2, stoppedAtIterations: [3, 5],
    logOnlyIterations: [2, 4], ordinaryStop: 12, result: 20 },
  contextualProcedure: { approach: 'one bounded procedure call with typed binds', scalarAtDeployedBreakpoint: 20, rollbackVerified: true },
  contextualPackage: { package: 'RB_PROBE_PACKAGE', publicEntry: 'RUN_JOB', source: 'PACKAGE BODY',
    scalarAtDeployedBreakpoint: 20, selectedDirectCallee: 'RB_PROBE_SECOND', selectedCalleeInput: 30,
    zeroArguments: true, rejectedUnsupportedSignatures: 7, rollbackVerified: true },
  scalarRecord: { executableLine: 7, amount: 7, arithmeticAndStringLength: 22, textResult: 'active  !', nullField: true,
    rejectedUnsupportedExpressions: 5, otherFrameRejected: true, stateUnchanged: true, rollbackVerified: true },
  booleanDateScalars: { executableLine: 12, dateWithTime: '2026-11-30T14:15:16', halfDayLater: '2026-12-01T02:15:16',
    dateDifference: '0.5', booleanNull: true, shortCircuit: true, recordFields: ['BOOLEAN', 'DATE'],
    rejectedUnsupportedExpressions: 10, stateUnchanged: true, rollbackVerified: true },
  packageSiblingStep: { source: 'RB_PROBE_SIBLINGS PACKAGE BODY', resolution: 'Oracle PL/Scope signature',
    candidates: ['FIRST_STEP', 'SECOND_STEP'], selected: 'SECOND_STEP', selectedInput: 15, scopedExpression: 45, rejectsCallerLocals: true,
    repeatedCallAmbiguityRejected: true, retainedOrdinaryBreakpoints: true, rollbackVerified: true },
  contextualPackageBatch: { package: 'RB_PROBE_BATCH', orderedEntries: ['SEED_RUN', 'READ_RUN'], firstInput: 7,
    secondSeesUncommittedRows: 1, secondTotal: 20, invalidLaterSignatureRejectedBeforeInvoke: true, rollbackVerified: true },
  expandableRecords: { paths: ['watch', 'hover', 'scopes'], fieldTypes: ['NUMBER', 'VARCHAR2', 'BOOLEAN', 'DATE'],
    fieldValues: ['7', 'active  ', 'NULL', 'TRUE', '2026-12-01T02:15:16'], namedPaging: true,
    staleReferencesRejectedOnStep: true, rollbackVerified: true }
}, null, 2) + '\n');
JS
fi
