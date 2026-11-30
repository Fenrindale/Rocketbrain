import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.PrintStream;
import java.lang.reflect.InvocationTargetException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.CallableStatement;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

final class ProbeWorker {
    private static final String WIRE = "RBPROBE1";
    private static final int LIMIT = 4 * 1024 * 1024;
    private static final String DRIVER = "oracle.jdbc.OracleDriver";
    private static final String PACKAGE = "SYS.DBMS_DEBUG.";
    private static final String DATE_OUTPUT = "'SYYYY-MM-DD\"T\"HH24:MI:SS'";
    private static final String DATE_INPUT = "'FXYYYY-MM-DD\"T\"HH24:MI:SS'";
    private static final String DATE_VALUE = "(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])"
        + "T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]";
    private static final String PROGRAM = "DECLARE p SYS.DBMS_DEBUG.program_info; rc BINARY_INTEGER; ";
    private static final String INFO = PACKAGE + "info_getStackDepth + " + PACKAGE + "info_getBreakpoint + " + PACKAGE + "info_getLineinfo";
    private static final String IDENTITY = "SELECT SYS_CONTEXT('USERENV','SERVICE_NAME'), SYS_CONTEXT('USERENV','CON_NAME'), "
        + "SYS_CONTEXT('USERENV','DB_UNIQUE_NAME'), SYS_CONTEXT('USERENV','INSTANCE'), SYS_CONTEXT('USERENV','SESSION_USER'), "
        + "SYS_CONTEXT('USERENV','SID') FROM SYS.DUAL";
    private static final String SOURCE = "SELECT LINE, TEXT FROM SYS.ALL_SOURCE WHERE OWNER=? AND NAME=? AND TYPE=? ORDER BY LINE";
    private static final String DEBUGGABLE = "SELECT PLSQL_DEBUG FROM SYS.ALL_PLSQL_OBJECT_SETTINGS WHERE OWNER=? AND NAME=? AND TYPE=?";
    private static final String ARGUMENTS = "SELECT POSITION, DATA_TYPE, IN_OUT FROM SYS.ALL_ARGUMENTS WHERE OWNER=? AND "
        + "OBJECT_NAME=? AND PACKAGE_NAME IS NULL AND DATA_LEVEL=0 ORDER BY POSITION";
    private static final String PACKAGE_ARGUMENTS = "SELECT P.SUBPROGRAM_ID, P.OVERLOAD, A.POSITION, A.DATA_TYPE, A.IN_OUT, "
        + "A.DEFAULTED, A.DATA_LEVEL, A.PLS_TYPE, A.TYPE_OWNER, A.TYPE_NAME, A.TYPE_SUBNAME, A.TYPE_LINK "
        + "FROM SYS.ALL_PROCEDURES P LEFT JOIN SYS.ALL_ARGUMENTS A ON A.OWNER=P.OWNER AND A.OBJECT_ID=P.OBJECT_ID "
        + "AND A.SUBPROGRAM_ID=P.SUBPROGRAM_ID AND A.PACKAGE_NAME=P.OBJECT_NAME AND A.OBJECT_NAME=P.PROCEDURE_NAME "
        + "WHERE P.OWNER=? AND P.OBJECT_NAME=? AND P.PROCEDURE_NAME=? AND P.OBJECT_TYPE='PACKAGE' ORDER BY A.POSITION";
    private static final String OBJECT_TYPE = "SELECT OBJECT_TYPE FROM SYS.ALL_OBJECTS WHERE OWNER=? AND OBJECT_NAME=? "
        + "AND OBJECT_TYPE IN ('PROCEDURE','FUNCTION','PACKAGE BODY')";
    private static final String PACKAGE_STEP_TARGETS = """
        WITH scope_rows AS (
          SELECT NAME, TYPE, SIGNATURE, USAGE, USAGE_ID, USAGE_CONTEXT_ID, LINE, COL
          FROM SYS.ALL_IDENTIFIERS
          WHERE OWNER=? AND OBJECT_NAME=? AND OBJECT_TYPE='PACKAGE BODY'
        ), members AS (
          SELECT d.*, LEAD(d.LINE, 1, 10001) OVER (ORDER BY d.LINE, d.COL) AS NEXT_LINE
          FROM scope_rows d
          JOIN scope_rows parent ON parent.USAGE_ID=d.USAGE_CONTEXT_ID
          LEFT JOIN scope_rows grandparent ON grandparent.USAGE_ID=parent.USAGE_CONTEXT_ID
          WHERE d.USAGE='DEFINITION' AND d.TYPE IN ('FUNCTION','PROCEDURE')
            AND (
              (parent.TYPE='PACKAGE' AND parent.USAGE IN ('DECLARATION','DEFINITION'))
              OR (parent.USAGE='DECLARATION' AND parent.TYPE=d.TYPE AND parent.SIGNATURE=d.SIGNATURE
                  AND grandparent.TYPE='PACKAGE' AND grandparent.USAGE IN ('DECLARATION','DEFINITION'))
            )
        )
        SELECT c.NAME, c.TYPE, c.COL, d.LINE, d.COL, d.NEXT_LINE-1, c.SIGNATURE
        FROM scope_rows c JOIN members d ON c.SIGNATURE=d.SIGNATURE AND c.NAME=d.NAME AND c.TYPE=d.TYPE
        WHERE c.USAGE='CALL' AND c.LINE=?
          AND d.NEXT_LINE>d.LINE AND (c.LINE<d.LINE OR c.LINE>=d.NEXT_LINE)
          AND NOT EXISTS (
            SELECT 1 FROM scope_rows n
            WHERE n.USAGE='DEFINITION' AND n.TYPE IN ('FUNCTION','PROCEDURE')
              AND n.LINE>d.LINE AND n.LINE<d.NEXT_LINE
          )
        ORDER BY c.COL
        """;
    private static final String[] WATCH = {"error_bogus_frame", "error_no_debug_info", "error_no_such_object", "error_unknown_type", "error_indexed_table", "error_nullvalue"};
    private static final String[] PAUSE = {"reason_interpreter_starting", "reason_breakpoint", "reason_enter", "reason_return", "reason_finish",
        "reason_line", "reason_interrupt", "reason_exception", "reason_exit", "reason_knl_exit", "reason_handler", "reason_timeout"};
    private static final String[] FLAGS = {"none", "break_next_line", "break_any_call", "break_any_return", "abort_execution"};
    private final PrintStream output;
    private final HashSet<Integer> ownedBreakpoints = new HashSet<>();
    private volatile DriverWorker.DriverLoader loader;
    private volatile Connection connection;
    private volatile CallableStatement prepared;
    private volatile CallableStatement running;
    private volatile boolean rolledBack;
    private volatile boolean aborted;
    private volatile boolean closed;
    private boolean target;
    private boolean initialized;
    private boolean configured;
    private boolean armed;
    private boolean attached;
    private String owner;
    private String returnType;
    private PackageRevision preparedPackage;

    private record Request(int id, String operation, int seconds, String[] values) { }
    private record Routine(String owner, String name, String kind) {
        boolean packaged() { return kind.equals("PACKAGE BODY"); }
        Routine specification() { return new Routine(owner, name, "PACKAGE"); }
        String programHandle() {
            return "p.owner := ?; p.name := ?; p.namespace := " + PACKAGE
                + (packaged() ? "namespace_pkg_body; " : "namespace_pkgspec_or_toplevel; ");
        }
    }
    private record PackageRevision(Routine body, String bodyHash, String specHash) { }
    private record Source(String hash, boolean debug, String text) { }
    private enum ExpressionType { NUMBER, VARCHAR2, BOOLEAN, DATE, NULL }
    private record Expression(ExpressionType type, String sql) { }
    private record ValueBind(ExpressionType type, String value) { }
    private static final class Rejected extends Exception {
        Rejected(String code) { super(code); }
    }

    ProbeWorker(PrintStream output) { this.output = output; }

    private static String literalCase(String expression, String fallback, String... constants) {
        var text = new StringBuilder("CASE ").append(expression).append(' ');
        for (String constant : constants) text.append("WHEN ").append(PACKAGE).append(constant).append(" THEN '").append(constant).append("' ");
        return text.append("ELSE '").append(fallback).append("' END").toString();
    }

    private static String status(String... failures) {
        String[] constants = new String[failures.length + 1];
        constants[0] = "success";
        System.arraycopy(failures, 0, constants, 1, failures.length);
        return "? := " + literalCase("rc", "unknown", constants) + "; ";
    }

    private static int integer(String value, int minimum, int maximum) throws Rejected {
        if (value == null || !value.matches("[0-9]{1,10}")) throw new Rejected("input");
        try {
            int parsed = Integer.parseInt(value);
            if (parsed < minimum || parsed > maximum) throw new Rejected("input");
            return parsed;
        } catch (NumberFormatException failure) { throw new Rejected("input"); }
    }

    private static boolean identifier(String value) { return value != null && value.matches("[A-Z][A-Z0-9_$#]{0,29}"); }
    private static String[] none() { return new String[0]; }
    private static void fields(Request request, int size) throws Rejected {
        if (request.values.length != size) throw new Rejected("input");
    }

    private String[] open(Request request) throws Exception {
        fields(request, 7);
        var values = request.values;
        if (connection != null || closed || !List.of("target", "controller").contains(values[0]) || values[2] == null ||
            !values[2].matches("[A-Za-z0-9][A-Za-z0-9._-]{0,127}") || !identifier(values[5]) || values[6] == null ||
            values[6].isEmpty() || values[6].length() > 1024) throw new Rejected("profile");
        int port = integer(values[1], 1, 65535);
        target = values[0].equals("target");
        owner = values[5];
        loader = new DriverWorker.DriverLoader(List.of(Path.of("driver.jar")));
        if (!loader.declaresDriver(DRIVER)) throw new Rejected("driver");
        Thread.currentThread().setContextClassLoader(loader);
        var driver = (Driver) Class.forName(DRIVER, true, loader).getDeclaredConstructor().newInstance();
        var settings = new Properties();
        settings.setProperty("user", owner);
        settings.setProperty("password", values[6]);
        settings.setProperty("oracle.net.CONNECT_TIMEOUT", Integer.toString(request.seconds * 1000));
        settings.setProperty("oracle.jdbc.ReadTimeout", "1805000");
        try { connection = driver.connect("jdbc:oracle:thin:@//127.0.0.1:" + port + "/" + values[2], settings); }
        finally { settings.clear(); values[6] = null; }
        if (connection == null) throw new Rejected("profile");
        connection.setAutoCommit(false);
        try (var query = connection.createStatement()) {
            query.setQueryTimeout(request.seconds);
            try (var result = query.executeQuery(IDENTITY)) {
                if (!result.next()) throw new Rejected("identity");
                String[] identity = new String[6];
                for (int index = 0; index < identity.length; index++) identity[index] = result.getString(index + 1);
                if (!values[2].equals(identity[0]) || !values[3].equals(identity[1]) || !values[4].equals(identity[2]) ||
                    !owner.equals(identity[4]) || result.next()) throw new Rejected("identity");
                return identity;
            }
        }
    }

    private Routine program(Request request) throws Rejected {
        if (request.values.length < 3 || !owner.equals(request.values[0]) || !identifier(request.values[1]) ||
            !List.of("FUNCTION", "PROCEDURE", "PACKAGE BODY").contains(request.values[2])) throw new Rejected("routine");
        return new Routine(owner, request.values[1], request.values[2]);
    }

    private PreparedStatement query(String sql, int seconds) throws SQLException {
        var statement = connection.prepareStatement(sql);
        try { statement.setQueryTimeout(seconds); return statement; }
        catch (SQLException failure) { statement.close(); throw failure; }
    }

    private static void bindProgram(PreparedStatement statement, Routine routine) throws SQLException {
        statement.setString(1, routine.owner);
        statement.setString(2, routine.name);
    }

    private CallableStatement call(String sql, int seconds) throws SQLException {
        var statement = connection.prepareCall(sql);
        try { statement.setQueryTimeout(seconds); return statement; }
        catch (SQLException failure) { statement.close(); throw failure; }
    }

    private Source source(Routine routine, int seconds, boolean includeText) throws Exception {
        var digest = MessageDigest.getInstance("SHA-256");
        var text = includeText ? new StringBuilder() : null;
        try (var statement = query(SOURCE, seconds)) {
            bindProgram(statement, routine);
            statement.setString(3, routine.kind);
            try (var data = statement.executeQuery()) {
                int expected = 1, size = 0;
                while (data.next()) {
                    if (data.getInt(1) != expected++ || expected > 10001) throw new Rejected("source");
                    String line = data.getString(2);
                    byte[] bytes = (line == null ? "" : line).getBytes(StandardCharsets.UTF_8);
                    if ((size += bytes.length) > 1024 * 1024) throw new Rejected("source");
                    digest.update(bytes);
                    if (text != null && line != null) text.append(line);
                }
                if (expected == 1) return null;
            }
        }
        try (var statement = query(DEBUGGABLE, seconds)) {
            bindProgram(statement, routine);
            statement.setString(3, routine.kind);
            try (var data = statement.executeQuery()) {
                return new Source(HexFormat.of().formatHex(digest.digest()), data.next() && "TRUE".equals(data.getString(1)),
                    text == null ? null : text.toString());
            }
        }
    }

    private String[] inspect(Request request) throws Exception {
        boolean includeText = request.values.length == 4 && "source".equals(request.values[3]);
        fields(request, includeText ? 4 : 3);
        Routine routine = program(request);
        Source source = source(routine, request.seconds, includeText);
        if (source == null) return none();
        if (!routine.packaged()) return new String[] {source.hash, Boolean.toString(source.debug), source.text};
        Source spec = source(routine.specification(), request.seconds, false);
        return spec == null ? none() : new String[] {source.hash, Boolean.toString(source.debug), source.text, spec.hash};
    }

    private String[] packageStepTargets(Request request) throws Exception {
        fields(request, 6);
        Routine routine = program(request);
        if (!routine.packaged()) throw new Rejected("routine");
        int line = integer(request.values[5], 1, 10000);
        requireSource(routine, request.values[3], request.seconds, true);
        requireSource(routine.specification(), request.values[4], request.seconds, false);
        var candidates = new ArrayList<String>();
        try (var statement = query(PACKAGE_STEP_TARGETS, request.seconds)) {
            bindProgram(statement, routine);
            statement.setInt(3, line);
            statement.setMaxRows(65);
            try (var rows = statement.executeQuery()) {
                while (rows.next()) {
                    if (candidates.size() >= 64 * 7) return none();
                    String name = rows.getString(1), type = rows.getString(2), signature = rows.getString(7);
                    if (!identifier(name) || !List.of("FUNCTION", "PROCEDURE").contains(type) ||
                        signature == null || !signature.matches("[A-Fa-f0-9]{32}")) continue;
                    candidates.add(name);
                    candidates.add(type);
                    for (int column = 3; column <= 6; column++) candidates.add(rows.getString(column));
                    candidates.add(signature);
                }
            }
        } catch (SQLException missingMetadata) {
            if (List.of(942, 1031).contains(missingMetadata.getErrorCode())) return none();
            throw missingMetadata;
        }
        requireSource(routine, request.values[3], request.seconds, true);
        requireSource(routine.specification(), request.values[4], request.seconds, false);
        return candidates.toArray(String[]::new);
    }

    private void requireSource(Routine routine, String hash, int seconds, boolean debug) throws Exception {
        Source observed = source(routine, seconds, false);
        if (observed == null || !observed.hash.equals(hash)) throw new Rejected("stale-source");
        if (debug && !observed.debug) throw new Rejected("no-debug-info");
    }

    private List<String> packageArguments(Routine routine, String entry, int seconds) throws Exception {
        var types = new ArrayList<String>();
        try (var statement = query(PACKAGE_ARGUMENTS, seconds)) {
            bindProgram(statement, routine);
            statement.setString(3, entry);
            try (var data = statement.executeQuery()) {
                Integer subprogram = null;
                while (data.next()) {
                    int current = data.getInt(1);
                    if (current <= 0 || data.getString(2) != null || subprogram != null && current != subprogram) {
                        throw new Rejected("package-signature");
                    }
                    subprogram = current;
                    int position = data.getInt(3);
                    if (data.wasNull()) {
                        if (!types.isEmpty() || data.next()) throw new Rejected("package-signature");
                        return types;
                    }
                    String type = data.getString(4);
                    String plsType = data.getString(8);
                    if (position != types.size() + 1 || types.size() == 64 || !("NUMBER".equals(type) || "VARCHAR2".equals(type)) ||
                        !"IN".equals(data.getString(5)) || !"N".equals(data.getString(6)) || data.getInt(7) != 0 ||
                        plsType != null && !type.equals(plsType) ||
                        data.getString(9) != null || data.getString(10) != null || data.getString(11) != null || data.getString(12) != null) {
                        throw new Rejected("package-signature");
                    }
                    types.add(type);
                }
                if (subprogram == null) throw new Rejected("package-signature");
            }
        }
        return types;
    }

    private List<String> standaloneArguments(Routine routine, int seconds) throws Exception {
        var argumentTypes = new ArrayList<String>();
        try (var statement = query(ARGUMENTS, seconds)) {
            bindProgram(statement, routine);
            try (var data = statement.executeQuery()) {
                while (data.next()) {
                    int position = data.getInt(1);
                    String type = data.getString(2);
                    if (!List.of("NUMBER", "VARCHAR2").contains(type)) throw new Rejected("stale-source");
                    if (position == 0 && returnType == null && routine.kind.equals("FUNCTION")) { returnType = type; continue; }
                    if (position != argumentTypes.size() + 1 || !"IN".equals(data.getString(3)) || argumentTypes.size() == 64) throw new Rejected("stale-source");
                    argumentTypes.add(type);
                }
            }
        }
        if (routine.kind.equals("FUNCTION") != (returnType != null)) throw new Rejected("stale-source");
        return argumentTypes;
    }

    private String[] prepare(Request request) throws Exception {
        Routine routine = program(request);
        int firstType = routine.packaged() ? 6 : 4;
        if (request.values.length < firstType || request.values.length > firstType + 128 ||
            request.values.length % 2 != 0 || prepared != null) throw new Rejected("input");
        requireSource(routine, request.values[3], request.seconds, true);
        String entry = routine.packaged() ? request.values[4] : null;
        PackageRevision revision = null;
        List<String> argumentTypes;
        if (routine.packaged()) {
            if (!identifier(entry)) throw new Rejected("routine");
            requireSource(routine.specification(), request.values[5], request.seconds, false);
            revision = new PackageRevision(routine, request.values[3], request.values[5]);
            argumentTypes = packageArguments(routine, entry, request.seconds);
        } else argumentTypes = standaloneArguments(routine, request.seconds);
        if (firstType + argumentTypes.size() * 2 != request.values.length) {
            throw new Rejected(routine.packaged() ? "package-signature" : "stale-source");
        }
        return stageInvocations(request, routine, List.of(invocation(routine, entry, argumentTypes.size())), argumentTypes, firstType, revision);
    }

    private String[] preparePackageBatch(Request request) throws Exception {
        Routine routine = program(request);
        if (!routine.packaged() || request.values.length < 10 || request.values.length > 142 ||
            request.values.length % 2 != 0 || prepared != null || returnType != null) throw new Rejected("input");
        int count = integer(request.values[5], 2, 4);
        int firstType = 6 + count * 2;
        if (firstType > request.values.length || firstType + 128 < request.values.length) throw new Rejected("input");
        var version = new PackageRevision(routine, request.values[3], request.values[4]);
        requireSource(routine, version.bodyHash, request.seconds, true);
        requireSource(routine.specification(), version.specHash, request.seconds, false);
        var calls = new ArrayList<String>(count);
        var argumentTypes = new ArrayList<String>();
        for (int index = 0; index < count; index++) {
            String entry = request.values[6 + index * 2];
            if (!identifier(entry)) throw new Rejected("routine");
            int supplied = integer(request.values[7 + index * 2], 0, 64);
            List<String> types = packageArguments(routine, entry, request.seconds);
            if (types.size() != supplied || argumentTypes.size() + supplied > 64) throw new Rejected("package-signature");
            calls.add(invocation(routine, entry, supplied));
            argumentTypes.addAll(types);
        }
        if (firstType + argumentTypes.size() * 2 != request.values.length) throw new Rejected("package-signature");
        return stageInvocations(request, routine, calls, argumentTypes, firstType, version);
    }

    private static String invocation(Routine routine, String entry, int count) {
        // Only the verified Oracle dictionary identifiers and bind placeholders enter the statement.
        String qualified = '"' + routine.owner + "\".\"" + routine.name + '"' + (entry == null ? "" : ".\"" + entry + '"');
        return qualified + "(" + String.join(",", java.util.Collections.nCopies(count, "?")) + ")";
    }

    private String[] stageInvocations(Request request, Routine routine, List<String> calls, List<String> argumentTypes,
        int firstType, PackageRevision revision) throws Exception {
        var statement = call("BEGIN " + (returnType == null ? "" : "? := ") + String.join("; ", calls) + "; END;", request.seconds);
        try {
            int at = 1;
            if (returnType != null) statement.registerOutParameter(at++, jdbcType(returnType));
            for (int index = 0; index < argumentTypes.size(); index++) {
                String type = argumentTypes.get(index), value = request.values[firstType + index * 2 + 1];
                if (!type.equals(request.values[firstType + index * 2])) {
                    throw new Rejected(routine.packaged() ? "package-signature" : "stale-source");
                }
                if (value == null) statement.setNull(at++, jdbcType(type));
                else if (type.equals("VARCHAR2") && value.getBytes(StandardCharsets.UTF_8).length <= 32767) statement.setString(at++, value);
                else if (type.equals("NUMBER") && value.length() <= 128 && value.matches("[+-]?[0-9]+(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]{1,3})?")) {
                    statement.setBigDecimal(at++, new BigDecimal(value));
                } else throw new Rejected("input");
            }
            preparedPackage = revision;
            prepared = statement;
            return none();
        } catch (Exception failure) { statement.close(); throw failure; }
    }

    private static int jdbcType(String type) { return type.equals("NUMBER") ? Types.NUMERIC : Types.VARCHAR; }

    private String[] invoke(Request request) throws Exception {
        fields(request, 0);
        var statement = prepared;
        if (statement == null || !armed) throw new Rejected("phase");
        prepared = null;
        try (statement) {
            if (preparedPackage != null) {
                requireSource(preparedPackage.body, preparedPackage.bodyHash, request.seconds, true);
                requireSource(preparedPackage.body.specification(), preparedPackage.specHash, request.seconds, false);
            }
            statement.setQueryTimeout(request.seconds);
            rolledBack = false;
            running = statement;
            statement.execute();
            if (returnType == null) return none();
            Object value = returnType.equals("NUMBER") ? statement.getBigDecimal(1) : statement.getString(1);
            return new String[] {returnType, value == null ? null : value.toString()};
        } finally { running = null; }
    }

    private String[] initialize(Request request) throws Exception {
        fields(request, 0);
        if (prepared == null || initialized) throw new Rejected("phase");
        try (var statement = call("BEGIN ? := " + PACKAGE + "INITIALIZE(NULL); END;", request.seconds)) {
            statement.registerOutParameter(1, Types.VARCHAR);
            statement.execute();
            initialized = true;
            return new String[] { statement.getString(1) };
        }
    }

    private String[] configureTimeout(Request request) throws Exception {
        fields(request, 1);
        int seconds = integer(request.values[0], 1, 300);
        try (var statement = call("BEGIN ? := " + PACKAGE + "SET_TIMEOUT(?); " +
            (target ? PACKAGE + "SET_TIMEOUT_BEHAVIOUR(" + PACKAGE + "abort_on_timeout); " : "") + "END;", request.seconds)) {
            statement.registerOutParameter(1, Types.INTEGER);
            statement.setInt(2, seconds);
            statement.execute();
            if (statement.getInt(1) != seconds) throw new Rejected("timeout");
            configured = true;
            return none();
        }
    }

    private String[] simple(Request request, String invocation, boolean hasId) throws Exception {
        fields(request, hasId ? 1 : 0);
        try (var statement = call("BEGIN " + PACKAGE + invocation + "; END;", request.seconds)) {
            if (hasId) {
                var id = request.values[0];
                if (id == null || id.isEmpty() || id.length() > 512 || id.codePoints().anyMatch(Character::isISOControl)) throw new Rejected("input");
                statement.setString(1, id);
            }
            statement.execute();
            return none();
        }
    }

    private String[] targetRunning(Request request) throws Exception {
        fields(request, 0);
        String sql = "DECLARE running BOOLEAN; BEGIN running := " + PACKAGE + "TARGET_PROGRAM_RUNNING; "
            + "? := CASE WHEN running THEN 'true' ELSE 'false' END; END;";
        try (var statement = call(sql, request.seconds)) {
            statement.registerOutParameter(1, Types.VARCHAR);
            statement.execute();
            return new String[] {statement.getString(1)};
        }
    }

    private static Expression pop(ArrayDeque<Expression> values) throws Rejected {
        if (values.isEmpty()) throw new Rejected("expression");
        return values.pop();
    }

    private static void require(Expression value, ExpressionType type) throws Rejected {
        if (value.type != type && value.type != ExpressionType.NULL) throw new Rejected("expression-types");
    }

    private static String predicate(Expression operand) throws Rejected {
        require(operand, ExpressionType.BOOLEAN);
        return operand.type == ExpressionType.NULL ? "(1 = NULL)" : operand.sql;
    }

    private static ExpressionType compatible(Expression left, Expression right) throws Rejected {
        if (left.type != right.type && left.type != ExpressionType.NULL && right.type != ExpressionType.NULL) {
            throw new Rejected("expression-types");
        }
        return left.type == ExpressionType.NULL ? right.type : left.type;
    }

    private static String sqlValue(Expression item) {
        if (item.type != ExpressionType.BOOLEAN) return item.sql;
        return "(CASE WHEN " + item.sql + " THEN 1 WHEN NOT " + item.sql + " THEN 0 END)";
    }

    private static Expression valueExpression(ExpressionType type, String valueSql) {
        return new Expression(type, type == ExpressionType.BOOLEAN ? "(" + valueSql + " = 1)" : valueSql);
    }

    private static Expression bindExpression(String operation, String value, ArrayList<ValueBind> bindings) throws Rejected {
        ExpressionType type = switch (operation) {
            case "NUMBER" -> ExpressionType.NUMBER;
            case "DATE" -> ExpressionType.DATE;
            default -> ExpressionType.VARCHAR2;
        };
        if ("CHAR".equals(operation) && (value == null || value.getBytes(StandardCharsets.UTF_8).length > 1024)
            || type == ExpressionType.NUMBER && value != null &&
                (value.length() > 128 || !value.matches("[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[Ee][+-]?[0-9]{1,3})?"))
            || type == ExpressionType.DATE && value != null && !value.matches(DATE_VALUE)
            || type == ExpressionType.VARCHAR2 && value != null &&
                (value.getBytes(StandardCharsets.UTF_8).length > 4000 || value.indexOf(0) != -1)) throw new Rejected("expression");
        String column = "RB_B" + bindings.size();
        bindings.add(new ValueBind(type, value));
        if ("CHAR".equals(operation) && !value.isEmpty()) {
            column = "CAST(" + column + " AS CHAR(" + value.codePointCount(0, value.length()) + " CHAR))";
        }
        if (type == ExpressionType.DATE) column = "TO_DATE(" + column + ", " + DATE_INPUT + ")";
        return new Expression(type, column);
    }

    private static Expression typedCall(String name, ArrayDeque<Expression> values,
        ExpressionType result, ExpressionType... inputs) throws Rejected {
        var arguments = new String[inputs.length];
        for (int index = inputs.length - 1; index >= 0; index--) {
            var operand = pop(values);
            require(operand, inputs[index]);
            arguments[index] = operand.sql;
        }
        return new Expression(result, name + "(" + String.join(", ", arguments) + ")");
    }

    private static Expression nullFallback(String name, ArrayDeque<Expression> values, int count) throws Rejected {
        var arguments = new String[count];
        var common = new Expression(ExpressionType.NULL, "NULL");
        for (int index = count - 1; index >= 0; index--) {
            var operand = pop(values);
            common = new Expression(compatible(common, operand), "NULL");
            arguments[index] = sqlValue(operand);
        }
        return common.type == ExpressionType.NULL ? common :
            valueExpression(common.type, name + "(" + String.join(", ", arguments) + ")");
    }

    private static Expression expressionOperation(String operation, ArrayDeque<Expression> values) throws Rejected {
        var number = ExpressionType.NUMBER;
        var text = ExpressionType.VARCHAR2;
        switch (operation) {
            case "NULL": return new Expression(ExpressionType.NULL, "NULL");
            case "TRUE": return new Expression(ExpressionType.BOOLEAN, "(1 = 1)");
            case "FALSE": return new Expression(ExpressionType.BOOLEAN, "(1 = 0)");
            case "BOOLEAN_NULL": return new Expression(ExpressionType.BOOLEAN, "(1 = NULL)");
            case "ABS_1", "CEIL_1", "FLOOR_1", "ROUND_1", "SIGN_1", "TRUNC_1":
                return typedCall(operation.substring(0, operation.length() - 2), values, number, number);
            case "MOD_2", "ROUND_2", "TRUNC_2":
                return typedCall(operation.substring(0, operation.length() - 2), values, number, number, number);
            case "LENGTH_1": return typedCall("LENGTH", values, number, text);
            case "LOWER_1", "UPPER_1", "TRIM_1":
                return typedCall(operation.substring(0, operation.length() - 2), values, text, text);
            case "REPLACE_2": return typedCall("REPLACE", values, text, text, text);
            case "REPLACE_3": return typedCall("REPLACE", values, text, text, text, text);
            case "SUBSTR_2": return typedCall("SUBSTR", values, text, text, number);
            case "SUBSTR_3": return typedCall("SUBSTR", values, text, text, number, number);
            case "NVL_2": return nullFallback("NVL", values, 2);
            case "COALESCE_2": return nullFallback("COALESCE", values, 2);
            case "COALESCE_3": return nullFallback("COALESCE", values, 3);
            case "CASE": {
                var fallback = pop(values);
                var selected = pop(values);
                var test = predicate(pop(values));
                return valueExpression(compatible(selected, fallback),
                    "(CASE WHEN " + test + " THEN " + sqlValue(selected) + " ELSE " + sqlValue(fallback) + " END)");
            }
            case "POS", "NEG": {
                var operand = pop(values);
                require(operand, ExpressionType.NUMBER);
                return new Expression(ExpressionType.NUMBER, ("POS".equals(operation) ? "(+" : "(-") + operand.sql + ")");
            }
            case "NOT": return new Expression(ExpressionType.BOOLEAN, "(NOT " + predicate(pop(values)) + ")");
            case "IS_NULL", "IS_NOT_NULL": {
                var operand = pop(values);
                return new Expression(ExpressionType.BOOLEAN, "(" + sqlValue(operand)
                    + ("IS_NULL".equals(operation) ? " IS NULL)" : " IS NOT NULL)"));
            }
            case "OR", "AND": {
                var right = predicate(pop(values));
                var left = predicate(pop(values));
                // PL/SQL short circuits even when the skipped operand would raise an error.
                String result = "AND".equals(operation)
                    ? "CASE WHEN NOT " + left + " THEN 0 WHEN NOT " + right + " THEN 0 WHEN " + left + " AND " + right + " THEN 1 END"
                    : "CASE WHEN " + left + " THEN 1 WHEN " + right + " THEN 1 WHEN NOT " + left + " AND NOT " + right + " THEN 0 END";
                return new Expression(ExpressionType.BOOLEAN, "(" + result + " = 1)");
            }
            default: break;
        }
        String symbol = switch (operation) {
            case "ADD" -> "+"; case "SUB" -> "-"; case "MUL" -> "*"; case "DIV" -> "/";
            case "CONCAT" -> "||"; case "EQ" -> "="; case "NE" -> "<>"; case "LT" -> "<";
            case "LE" -> "<="; case "GT" -> ">"; case "GE" -> ">=";
            default -> throw new Rejected("expression");
        };
        var right = pop(values);
        var left = pop(values);
        ExpressionType type;
        String a = sqlValue(left), b = sqlValue(right);
        if (List.of("ADD", "SUB", "MUL", "DIV").contains(operation)) {
            if (left.type == ExpressionType.DATE || right.type == ExpressionType.DATE) {
                if ("SUB".equals(operation) && left.type == ExpressionType.DATE && right.type == ExpressionType.DATE) {
                    type = ExpressionType.NUMBER;
                } else if (left.type == ExpressionType.DATE && List.of("ADD", "SUB").contains(operation)) {
                    require(right, ExpressionType.NUMBER);
                    if (right.type == ExpressionType.NULL) b = "CAST(NULL AS NUMBER)";
                    type = ExpressionType.DATE;
                } else if (right.type == ExpressionType.DATE && "ADD".equals(operation)) {
                    require(left, ExpressionType.NUMBER);
                    if (left.type == ExpressionType.NULL) a = "CAST(NULL AS NUMBER)";
                    type = ExpressionType.DATE;
                } else throw new Rejected("expression-types");
            } else {
                type = ExpressionType.NUMBER;
                require(left, type);
                require(right, type);
            }
        } else if ("CONCAT".equals(operation)) {
            type = ExpressionType.VARCHAR2;
            require(left, type);
            require(right, type);
        } else {
            var common = compatible(left, right);
            if (common == ExpressionType.BOOLEAN && !List.of("EQ", "NE").contains(operation)) throw new Rejected("expression-types");
            type = ExpressionType.BOOLEAN;
        }
        return new Expression(type, "(" + a + " " + symbol + " " + b + ")");
    }

    private String[] evaluate(Request request) throws Exception {
        if (request.values.length == 0 || request.values.length % 2 != 0 || request.values.length > 96) throw new Rejected("expression");
        var stack = new ArrayDeque<Expression>();
        var bindings = new ArrayList<ValueBind>();
        for (int i = 0; i < request.values.length; i += 2) {
            String op = request.values[i], value = request.values[i + 1];
            if (op == null) throw new Rejected("expression");
            if (List.of("NUMBER", "VARCHAR2", "CHAR", "DATE").contains(op)) stack.push(bindExpression(op, value, bindings));
            else {
                if (value != null) throw new Rejected("expression");
                var expression = expressionOperation(op, stack);
                if (expression.sql.length() > 12000) throw new Rejected("expression-range");
                stack.push(expression);
            }
        }
        if (stack.size() != 1) throw new Rejected("expression");
        var expression = stack.pop();
        String sql = switch (expression.type) {
            case BOOLEAN -> "CASE WHEN " + expression.sql + " THEN 'TRUE' WHEN NOT " + expression.sql + " THEN 'FALSE' ELSE NULL END";
            case DATE -> "TO_CHAR(" + expression.sql + ", " + DATE_OUTPUT + ")";
            default -> expression.sql;
        };
        // Every value stays a bind; generated columns let predicate rendering reuse it.
        if (bindings.isEmpty()) sql = "SELECT " + sql + " FROM SYS.DUAL";
        else {
            var columns = new ArrayList<String>();
            for (int i = 0; i < bindings.size(); i++) columns.add("? RB_B" + i);
            sql = "WITH RB_VALS AS (SELECT " + String.join(", ", columns) + " FROM SYS.DUAL) SELECT " + sql + " FROM RB_VALS";
        }
        try (var statement = query(sql, request.seconds)) {
            for (int i = 0; i < bindings.size(); i++) {
                var bind = bindings.get(i);
                if (bind.value == null) statement.setNull(i + 1, bind.type == ExpressionType.NUMBER ? Types.NUMERIC : Types.VARCHAR);
                else if (bind.type == ExpressionType.NUMBER) statement.setBigDecimal(i + 1, new BigDecimal(bind.value));
                else statement.setString(i + 1, bind.value);
            }
            try (var result = statement.executeQuery()) {
                if (!result.next()) throw new Rejected("expression");
                String value;
                if (expression.type == ExpressionType.NUMBER) {
                    var number = result.getBigDecimal(1);
                    value = number == null ? null : number.stripTrailingZeros().toPlainString();
                } else {
                    value = result.getString(1);
                    if (value != null && expression.type == ExpressionType.DATE) {
                        value = value.trim();
                        if (!value.matches(DATE_VALUE)) throw new Rejected("expression-date");
                    }
                }
                if (value != null && value.getBytes(StandardCharsets.UTF_8).length > 32767) throw new Rejected("expression-range");
                return new String[] {expression.type.name(), value};
            }
        } catch (SQLException failure) {
            if (failure.getErrorCode() == 1476) throw new Rejected("expression-divide");
            if (failure.getErrorCode() >= 1800 && failure.getErrorCode() < 1900) throw new Rejected("expression-date");
            if (List.of(1426, 1489, 1722, 6502, 17026).contains(failure.getErrorCode())) throw new Rejected("expression-range");
            throw failure;
        }
    }

    private String[] event(Request request, boolean continuing) throws Exception {
        fields(request, continuing ? 1 : 0);
        String flags = continuing ? request.values[0] : "none";
        if (!List.of(FLAGS).contains(flags)) throw new Rejected("input");
        String command = continuing ? "CONTINUE(r, " + (flags.equals("none") ? "0" : PACKAGE + flags) + ", " + INFO + ")" : "SYNCHRONIZE(r, " + INFO + ")";
        String sql = "DECLARE r SYS.DBMS_DEBUG.runtime_info; rc BINARY_INTEGER; BEGIN rc := " + PACKAGE + command + "; "
            + status("error_timeout", "error_communication") + "? := " + literalCase("r.reason", "unknown", PAUSE)
            + "; ? := CASE WHEN NVL(r.terminated, 0) = 0 THEN '0' ELSE '1' END; "
            + "? := r.line#; ? := r.stackdepth; ? := r.breakpoint; ? := r.program.owner; ? := r.program.name; ? := r.program.dblink; "
            + "? := CASE WHEN r.program.namespace = " + PACKAGE + "namespace_pkg_body OR r.program.libunittype = "
            + PACKAGE + "libunittype_package_body THEN 1 ELSE 0 END; END;";
        String[] values = new String[10];
        boolean inPackageBody;
        try (var statement = call(sql, request.seconds)) {
            for (int index = 1; index <= 9; index++) statement.registerOutParameter(index, index >= 4 && index <= 6 ? Types.INTEGER : Types.VARCHAR);
            statement.registerOutParameter(10, Types.INTEGER);
            statement.execute();
            for (int index = 0; index < 8; index++) values[index] = statement.getString(index + 1);
            values[9] = statement.getString(9);
            inPackageBody = statement.getInt(10) == 1;
        }
        if ("success".equals(values[0]) && owner.equals(values[6]) && identifier(values[7]) && values[9] == null && "0".equals(values[2])) {
            try (var statement = query(OBJECT_TYPE, request.seconds)) {
                statement.setString(1, owner);
                statement.setString(2, values[7]);
                try (ResultSet rows = statement.executeQuery()) {
                    if (rows.next()) {
                        String kind = rows.getString(1);
                        if (inPackageBody == "PACKAGE BODY".equals(kind)) values[8] = kind;
                    }
                }
            }
        }
        return values;
    }

    private String[] lineMap(Request request) throws Exception {
        fields(request, 3);
        Routine routine = program(request);
        try (var statement = call(PROGRAM + "next_line BINARY_INTEGER; points BINARY_INTEGER; bits RAW(32767); BEGIN " + routine.programHandle()
            + "rc := " + PACKAGE + "GET_LINE_MAP(p, next_line, points, bits); " + status("error_no_debug_info", "error_bad_handle")
            + "? := bits; END;", request.seconds)) {
            bindProgram(statement, routine);
            statement.registerOutParameter(3, Types.VARCHAR);
            statement.registerOutParameter(4, Types.VARBINARY);
            statement.execute();
            byte[] bits = statement.getBytes(4);
            return new String[] {statement.getString(3), bits == null ? null : Base64.getEncoder().encodeToString(bits)};
        }
    }

    private String[] breakpoint(Request request, boolean create) throws Exception {
        fields(request, create ? 4 : 1);
        Routine routine = create ? program(request) : null;
        String sql = create ? PROGRAM + "bp BINARY_INTEGER; BEGIN " + routine.programHandle() + "rc := " + PACKAGE
            + "SET_BREAKPOINT(p, ?, bp, 0, 0); " + status("error_illegal_line", "error_bad_handle") + "? := bp; END;"
            : "DECLARE rc BINARY_INTEGER; BEGIN rc := " + PACKAGE + "DELETE_BREAKPOINT(?); "
                + status("error_no_such_breakpt", "error_idle_breakpt", "error_stale_breakpt") + "END;";
        try (var statement = call(sql, request.seconds)) {
            if (create) bindProgram(statement, routine);
            int at = create ? 3 : 1;
            int value = integer(request.values[create ? 3 : 0], 1, create ? 262143 : Integer.MAX_VALUE);
            statement.setInt(at, value);
            statement.registerOutParameter(at + 1, Types.VARCHAR);
            if (create) statement.registerOutParameter(at + 2, Types.INTEGER);
            statement.execute();
            String status = statement.getString(at + 1);
            if (create) {
                int id = statement.getInt(at + 2);
                if ("success".equals(status) && id > 0) ownedBreakpoints.add(id);
                return new String[] {status, id > 0 ? Integer.toString(id) : null};
            }
            if (List.of("success", "error_no_such_breakpt", "error_idle_breakpt", "error_stale_breakpt").contains(status)) ownedBreakpoints.remove(value);
            return new String[] {status};
        }
    }

    private String[] toggleBreakpoint(Request request) throws Exception {
        fields(request, 2);
        int id = integer(request.values[0], 1, Integer.MAX_VALUE);
        int enabled = integer(request.values[1], 0, 1);
        if (!ownedBreakpoints.contains(id)) return new String[] {"error_no_such_breakpt"};
        String operation = enabled == 1 ? "ENABLE_BREAKPOINT" : "DISABLE_BREAKPOINT";
        try (var statement = call("DECLARE rc BINARY_INTEGER; BEGIN rc := " + PACKAGE + operation + "(?); "
            + status("error_no_such_breakpt", "error_idle_breakpt") + "END;", request.seconds)) {
            statement.setInt(1, id);
            statement.registerOutParameter(2, Types.VARCHAR);
            statement.execute();
            return new String[] {statement.getString(2)};
        }
    }

    private String[] value(Request request, boolean date) throws Exception {
        fields(request, 2);
        String name = request.values[0];
        if (name == null || !name.matches("[A-Z][A-Z0-9_$#]{0,29}(\\.[A-Z][A-Z0-9_$#]{0,29})?") ||
            !"0".equals(request.values[1])) throw new Rejected("input");
        try (var statement = call("DECLARE rc BINARY_INTEGER; scalar_value VARCHAR2(32767); BEGIN rc := " + PACKAGE
            + "GET_VALUE(?, ?, scalar_value, " + (date ? DATE_OUTPUT : "NULL") + "); "
            + status(WATCH) + "? := scalar_value; END;", request.seconds)) {
            statement.setString(1, name);
            statement.setInt(2, 0);
            statement.registerOutParameter(3, Types.VARCHAR);
            statement.registerOutParameter(4, Types.VARCHAR);
            statement.execute();
            return new String[] {statement.getString(3), statement.getString(4)};
        }
    }

    private void abortPhysical() throws Exception {
        Connection current = connection;
        if (current == null || aborted || closed) return;
        Class.forName("oracle.jdbc.OracleConnection", false, loader).getMethod("abort").invoke(current);
        aborted = true;
    }

    private void normalClose() throws Exception {
        if (closed) return;
        if (connection != null && !rolledBack && !aborted) throw new Rejected("rollback-required");
        if (prepared != null && !aborted) prepared.close();
        if (connection != null) connection.close();
        closed = true;
        if (loader != null) loader.close();
    }

    private String[] route(Request request) throws Exception {
        String operation = request.operation;
        if (operation.equals("open")) return open(request);
        if (connection == null || closed || aborted && !operation.equals("close")) throw new Rejected("closed");
        if (List.of("prepare", "prepare-package-batch", "initialize", "arm", "invoke", "cancel").contains(operation) && !target
            || List.of("inspect", "package-step-targets", "attach", "target-running", "synchronize", "advance", "line-map", "set-breakpoint", "delete-breakpoint", "toggle-breakpoint", "get-value", "get-date", "evaluate", "detach").contains(operation) && target) {
            throw new Rejected("role");
        }
        if (List.of("package-step-targets", "target-running", "synchronize", "advance", "line-map", "set-breakpoint", "delete-breakpoint", "toggle-breakpoint", "get-value", "get-date", "evaluate", "detach").contains(operation) && !attached) {
            throw new Rejected("phase");
        }
        return switch (operation) {
            case "prepare" -> prepare(request);
            case "prepare-package-batch" -> preparePackageBatch(request);
            case "initialize" -> initialize(request);
            case "arm" -> {
                if (!initialized || !configured || armed) throw new Rejected("phase");
                var reply = simple(request, "DEBUG_ON(immediate => FALSE)", false);
                armed = true;
                yield reply;
            }
            case "invoke" -> invoke(request);
            case "timeout" -> configureTimeout(request);
            case "inspect" -> inspect(request);
            case "package-step-targets" -> packageStepTargets(request);
            case "attach" -> {
                if (!configured || attached) throw new Rejected("phase");
                var reply = simple(request, "ATTACH_SESSION(?)", true);
                attached = true;
                yield reply;
            }
            case "target-running" -> targetRunning(request);
            case "synchronize" -> event(request, false);
            case "advance" -> event(request, true);
            case "line-map" -> lineMap(request);
            case "set-breakpoint" -> breakpoint(request, true);
            case "delete-breakpoint" -> breakpoint(request, false);
            case "toggle-breakpoint" -> toggleBreakpoint(request);
            case "get-value", "get-date" -> value(request, operation.equals("get-date"));
            case "evaluate" -> evaluate(request);
            case "detach" -> { var reply = simple(request, "DETACH_SESSION", false); attached = false; ownedBreakpoints.clear(); yield reply; }
            case "cancel" -> { fields(request, 0); var statement = running; if (statement != null) statement.cancel(); yield none(); }
            case "rollback" -> { fields(request, 0); connection.rollback(); rolledBack = true; yield none(); }
            case "abort" -> { fields(request, 0); abortPhysical(); yield none(); }
            case "close" -> { fields(request, 0); normalClose(); yield none(); }
            default -> throw new Rejected("operation");
        };
    }

    private void reply(int id, String status, String... values) {
        var line = new StringBuilder(WIRE).append('\t').append(id).append('\t').append(status);
        for (String value : values) line.append('\t').append(value == null ? "-" : Base64.getEncoder().encodeToString(value.getBytes(StandardCharsets.UTF_8)));
        if (line.length() > LIMIT) { reply(id, "error", "limit"); return; }
        output.println(line);
        output.flush();
    }

    private void respond(Request request) {
        try { reply(request.id, "ok", route(request)); }
        catch (Exception failure) {
            Throwable cause = failure instanceof InvocationTargetException call ? call.getCause() : failure;
            if (cause instanceof Rejected rejected) reply(request.id, "error", rejected.getMessage());
            else if (cause instanceof SQLException sql && sql.getErrorCode() > 0 && sql.getErrorCode() <= 99999) {
                reply(request.id, "error", String.format(Locale.ROOT, "ORA-%05d", sql.getErrorCode()));
            } else reply(request.id, "error", "worker");
        }
    }

    private static String readLine(InputStream input) throws Exception {
        var bytes = new ByteArrayOutputStream();
        for (int count = 0; count < LIMIT; count++) {
            int code = input.read();
            if (code == -1) return null;
            if (code == '\n') return bytes.toString(StandardCharsets.US_ASCII);
            if (code > 127) throw new Rejected("protocol");
            bytes.write(code);
        }
        throw new Rejected("limit");
    }

    private static ThreadPoolExecutor executor(String thread) {
        return new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1), runnable -> {
            var result = new Thread(runnable, thread);
            result.setDaemon(true);
            return result;
        });
    }

    private void loop(InputStream input) throws Exception {
        var control = executor("oracle-probe-control");
        var io = executor("oracle-probe-jdbc");
        var disconnect = executor("oracle-probe-disconnect");
        int previous = 0;
        try {
            for (String line; (line = readLine(input)) != null;) {
                String[] fields = line.split("\t", -1);
                if (fields.length < 4 || fields.length > 146 || !WIRE.equals(fields[0])) throw new Rejected("protocol");
                int id = integer(fields[1], previous + 1, Integer.MAX_VALUE - 1);
                previous = id;
                int timeoutMs = integer(fields[3], 1, 1800000);
                String[] args = Arrays.copyOfRange(fields, 4, fields.length);
                for (int index = 0; index < args.length; index++) args[index] = args[index].equals("-") ? null : new String(Base64.getDecoder().decode(args[index]), StandardCharsets.UTF_8);
                var request = new Request(id, fields[2], (timeoutMs + 999) / 1000, args);
                var selected = switch (request.operation) {
                    case "cancel" -> control;
                    case "abort", "close" -> disconnect;
                    default -> io;
                };
                try { selected.execute(() -> respond(request)); }
                catch (RejectedExecutionException busy) { reply(id, "error", "busy"); }
            }
        } finally {
            io.shutdownNow();
            control.shutdownNow();
            disconnect.shutdownNow();
            if (!closed && !rolledBack && !aborted) abortPhysical();
            normalClose();
        }
    }

    public static void main(String[] args) throws Exception {
        var output = System.out;
        System.setOut(new PrintStream(java.io.OutputStream.nullOutputStream()));
        new ProbeWorker(output).loop(new BufferedInputStream(System.in));
    }
}
