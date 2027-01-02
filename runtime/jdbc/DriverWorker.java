import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.PrintStream;
import java.io.Reader;
import java.net.URL;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.CodeSource;
import java.security.MessageDigest;
import java.security.SecureClassLoader;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.Driver;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.sql.Statement;
import java.sql.Types;
import java.util.Base64;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HexFormat;
import java.util.Locale;
import java.util.List;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicReference;
import java.util.jar.JarFile;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

class DriverWorker {
    private static final int CELL_BYTES = 64 * 1024;
    private static final int MAX_COLUMNS = 128;
    private static final String PROTOCOL = "RBJDBC1";
    private static final PrintStream WIRE = System.out;
    private static final AtomicReference<Statement> ACTIVE = new AtomicReference<>();
    private static Logger CAPTURE_LOGGER;
    private static Handler CAPTURE_HANDLER;
    private static boolean cancelled = false;

    static final class DriverLoader extends SecureClassLoader implements AutoCloseable {
        private record Archive(URL source, JarFile file) { }
        private final List<Archive> archives = new ArrayList<>();

        DriverLoader(List<Path> paths) throws Exception {
            super(ClassLoader.getPlatformClassLoader());
            try {
                for (Path path : paths) archives.add(new Archive(path.toUri().toURL(),
                    new JarFile(path.toFile(), true, JarFile.OPEN_READ, Runtime.version())));
            } catch (Exception failure) {
                close();
                throw failure;
            }
        }

        boolean declaresDriver(String name) {
            return archives.getFirst().file().getJarEntry(name.replace('.', '/') + ".class") != null;
        }

        @Override protected Class<?> findClass(String name) throws ClassNotFoundException {
            for (Archive archive : archives) {
                var entry = archive.file().getJarEntry(name.replace('.', '/') + ".class");
                if (entry == null) continue;
                if (entry.getSize() > 16L * 1024 * 1024) throw new ClassNotFoundException(name);
                try (var stream = archive.file().getInputStream(entry)) {
                    byte[] bytes = stream.readNBytes(16 * 1024 * 1024 + 1);
                    if (bytes.length != entry.getSize()) throw new ClassNotFoundException(name);
                    return defineClass(name, bytes, 0, bytes.length, new CodeSource(archive.source(), entry.getCodeSigners()));
                } catch (java.io.IOException error) { throw new ClassNotFoundException(name, error); }
            }
            throw new ClassNotFoundException(name);
        }

        private URL resource(Archive archive, String name) {
            var entry = archive.file().getJarEntry(name);
            if (entry == null) return null;
            try {
                String entryPath = new URI(null, null, "/" + entry.getRealName(), null).getRawPath();
                return URI.create("jar:" + archive.source().toExternalForm() + "!" + entryPath).toURL();
            } catch (Exception ignored) { return null; }
        }

        @Override protected URL findResource(String name) {
            for (Archive archive : archives) {
                URL found = resource(archive, name);
                if (found != null) return found;
            }
            return null;
        }

        @Override protected Enumeration<URL> findResources(String name) {
            List<URL> found = new ArrayList<>();
            for (Archive archive : archives) {
                URL location = resource(archive, name);
                if (location != null) found.add(location);
            }
            return Collections.enumeration(found);
        }

        @Override public void close() throws java.io.IOException {
            java.io.IOException failure = null;
            for (Archive archive : archives) {
                try { archive.file().close(); }
                catch (java.io.IOException error) { failure = error; }
            }
            if (failure != null) throw failure;
        }
    }

    static void emit(String tag, String... fields) throws Exception {
        var row = new StringBuilder(PROTOCOL).append('\t').append(tag);
        for (String field : fields) {
            row.append('\t');
            if (field == null) {
                row.append('-');
            } else {
                byte[] data = field.getBytes(StandardCharsets.UTF_8);
                if (data.length > CELL_BYTES) throw new SQLException("Output cell limit", "RB001");
                row.append(Base64.getEncoder().encodeToString(data));
            }
        }
        WIRE.println(row);
    }

    static String input(BufferedReader reader) throws Exception {
        String line = reader.readLine();
        if (line == null || line.length() > 176000) throw new Exception("Protocol input invalid");
        return new String(Base64.getDecoder().decode(line), StandardCharsets.UTF_8);
    }

    // Only fixed metadata from JUL records crosses the worker protocol. Raw
    // messages, parameters and thrown exceptions can contain SQL or secrets.
    static void configureDriverLog(String className, String levelName) throws Exception {
        if (levelName.isEmpty()) return;
        if (!List.of("INFO", "FINE", "FINEST").contains(levelName))
            throw new SQLException("Unsupported driver log level", "RB012");
        String provider, namespace;
        switch (className) {
            case "org.mariadb.jdbc.Driver" -> {
                provider = "mariadb";
                namespace = "org.mariadb.jdbc";
                System.setProperty("mariadb.logging.fallback", "JDK");
            }
            case "org.postgresql.Driver" -> { provider = "postgresql"; namespace = "org.postgresql"; }
            case "com.mysql.cj.jdbc.Driver" -> { provider = "mysql"; namespace = "MySQL"; }
            default -> throw new SQLException("Unsupported driver logger", "RB012");
        }
        Logger logger = Logger.getLogger(namespace);
        logger.setUseParentHandlers(false);
        logger.setLevel(Level.parse(levelName));
        Handler handler = new Handler() {
            private int records;
            @Override public synchronized void publish(LogRecord record) {
                if (record == null || !isLoggable(record) || records >= 128) return;
                String value = record.getLevel().getName();
                if (!List.of("SEVERE", "WARNING", "INFO", "CONFIG", "FINE", "FINER", "FINEST").contains(value)) return;
                records++;
                try { emit("L", provider, value); }
                catch (Exception ignored) { }
            }
            @Override public void flush() { }
            @Override public void close() { }
        };
        handler.setLevel(Level.parse(levelName));
        logger.addHandler(handler);
        CAPTURE_LOGGER = logger;
        CAPTURE_HANDLER = handler;
    }

    static void observeCancel(BufferedReader in) {
        Thread reader = new Thread(() -> {
            try {
                if ("CANCEL".equals(in.readLine())) {
                    Statement statement;
                    synchronized (ACTIVE) {
                        cancelled = true;
                        statement = ACTIVE.get();
                    }
                    if (statement != null) statement.cancel();
                }
            } catch (Exception ignored) {
                // The process owner closes the child after its cancellation grace period.
            }
        });
        reader.setDaemon(true);
        reader.start();
    }

    static void verifyJar(Path file, String expected) throws Exception {
        if (Files.size(file) > 64L * 1024 * 1024) throw new SQLException("JAR limit", "RB002");
        var digest = MessageDigest.getInstance("SHA-256");
        try (var stream = new DigestInputStream(Files.newInputStream(file), digest)) {
            stream.transferTo(OutputStream.nullOutputStream());
        }
        if (!HexFormat.of().formatHex(digest.digest()).equals(expected)) throw new SQLException("JAR changed", "RB002");
    }

    static boolean isPostgres(DatabaseMetaData metadata) throws Exception {
        return "postgresql".equals(metadata.getDatabaseProductName().toLowerCase(Locale.ROOT));
    }

    static boolean isClickHouse(DatabaseMetaData metadata) throws SQLException {
        return "clickhouse".equals(metadata.getDatabaseProductName().toLowerCase(Locale.ROOT));
    }

    static void rollbackReadOnly(Connection connection, DatabaseMetaData metadata) throws SQLException {
        // ClickHouse JDBC v2 is auto-commit only and rejects rollback().
        if (!isClickHouse(metadata)) connection.rollback();
    }

    static void readOnly(Connection connection, DatabaseMetaData metadata) throws Exception {
        String product = metadata.getDatabaseProductName().toLowerCase(Locale.ROOT);
        // ClickHouse JDBC v2 treats setReadOnly as a hint and rejects
        // setAutoCommit(false). The ClickHouse dialog restricts its console
        // syntax; use a least-privilege database account as well.
        if (product.equals("clickhouse")) return;
        // SQLServerConnection.setReadOnly is unsupported by the Microsoft driver, that of DuckDB throws and
        // that of H2 does nothing. The host accepts one bounded SELECT and rolls this transaction back.
        // The network client of Derby only gives a warning.
        if (product.equals("microsoft sql server") || product.equals("duckdb") || product.equals("h2") ||
                product.equals("apache derby") && String.valueOf(metadata.getDriverName()).toLowerCase(Locale.ROOT).contains("network client")) {
            connection.setAutoCommit(false);
            return;
        }
        // JDBC setReadOnly is only a hint. Oracle has a server-enforced
        // read-only transaction; it must be the first statement after disabling
        // autocommit. A failure must stop the query rather than downgrade it.
        if (product.startsWith("oracle")) {
            connection.setAutoCommit(false);
            try (Statement statement = connection.createStatement()) {
                statement.setQueryTimeout(5);
                statement.execute("SET TRANSACTION READ ONLY");
            } catch (SQLException error) {
                throw new SQLException("Oracle read-only transaction required", "RB003", error);
            }
            return;
        }
        connection.setReadOnly(true);
        if (isPostgres(metadata)) {
            try (Statement statement = connection.createStatement()) {
                statement.setQueryTimeout(5);
                statement.execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
                statement.execute("SET standard_conforming_strings = on");
                connection.setAutoCommit(false);
                try (ResultSet setting = statement.executeQuery("SHOW transaction_read_only")) {
                    if (!setting.next() || !"on".equals(setting.getString(1))) throw new SQLException("PostgreSQL read only required", "RB003");
                }
            }
            return;
        } else if (product.contains("mysql") || product.contains("mariadb")) {
            try (Statement statement = connection.createStatement()) {
                statement.setQueryTimeout(5);
                statement.execute("SET SESSION TRANSACTION READ ONLY");
            }
        } else if (!connection.isReadOnly()) {
            throw new SQLException("The driver did not accept a read-only connection", "RB003");
        }
        connection.setAutoCommit(false);
    }

    // How the engine keeps a name that stands without quotes: in capitals, in small letters, or as it is written. "none" where such a name can mean
    // another object than the one that is shown under it.
    static String namesWithout(DatabaseMetaData metadata) {
        try {
            if (metadata.storesUpperCaseIdentifiers()) return "upper";
            if (metadata.storesLowerCaseIdentifiers()) return "lower";
            return metadata.supportsMixedCaseIdentifiers() || metadata.storesMixedCaseIdentifiers() && !metadata.supportsMixedCaseQuotedIdentifiers() ? "any" : "none";
        } catch (Exception | LinkageError unknown) { return "none"; }
    }

    static String nameMark(DatabaseMetaData metadata) { try { return metadata.getIdentifierQuoteString(); } catch (Exception | LinkageError unknown) { return null; } }

    static final int TABLES = 5000, COLUMNS = 5000, SCHEMAS = 2000, SCHEMAS_READ = 200;

    /** What the lists of a catalog may still take: rows of tables, bytes of their comments, and bytes of the names in the schemas besides the current one. */
    static final class Room { int rows, remarks = 256 * 1024; final int[] names = { 1024 * 1024 }; }

    // The rules of src/db/schema-scope.js: every schema (A), the current one (D), one by its name (N...) and some by an expression (P...), or none at all (X).
    static boolean isChosen(String[] rules, String name, boolean isCurrent) {
        for (String rule : rules) {
            if (rule.equals("A") || rule.equals("D") && isCurrent || rule.startsWith("N") && rule.substring(1).equals(name)) return true;
            if (!rule.startsWith("P")) continue;
            try { if (java.util.regex.Pattern.compile(rule.substring(1)).matcher(name).matches()) return true; }
            catch (java.util.regex.PatternSyntaxException | StackOverflowError unusable) { }
        }
        return false;
    }

    /** The schemas of the database the connection is in, as the driver lists them. One without schemas, or without a list of them, has none here. */
    static List<String> schemas(DatabaseMetaData metadata, String catalog) {
        var names = new java.util.TreeSet<String>();
        try (ResultSet found = metadata.getSchemas()) {
            while (names.size() <= SCHEMAS && found.next()) {
                String name = found.getString("TABLE_SCHEM"), place = field(found, "TABLE_CATALOG");
                if (name == null || name.isEmpty() || name.length() > 1024 || name.indexOf('\0') >= 0) continue;
                if (place == null || place.isEmpty() || nullText(catalog).isEmpty() || place.equalsIgnoreCase(catalog)) names.add(name);
            }
        } catch (Exception | LinkageError unsupported) { }
        return new ArrayList<>(names);
    }

    static void catalog(Connection connection, DatabaseMetaData metadata, String scope) throws Exception {
        String catalog = connection.getCatalog(), schema = connection.getSchema();
        emit("I", metadata.getDatabaseProductName(), metadata.getDatabaseProductVersion(), metadata.getDriverName(),
            metadata.getDriverVersion(), catalog, schema, namesWithout(metadata), nameMark(metadata));
        List<String> all = nullText(schema).isEmpty() ? List.of() : schemas(metadata, catalog);
        var others = new ArrayList<String>();
        String[] rules = scope.split("\0");
        if (!scope.isEmpty()) for (String name : all) if (!name.equals(schema) && isChosen(rules, name, false)) others.add(name);
        // Where the rules find nothing, the current schema is read, as it is without a rule.
        boolean isRead = !scope.equals("X") && (scope.isEmpty() || others.isEmpty() || isChosen(rules, nullText(schema), true));
        if (!all.isEmpty()) {
            for (String name : all.subList(0, Math.min(all.size(), SCHEMAS))) emit("S", name);
            emit("SCHEMAS", Boolean.toString(all.size() > SCHEMAS), Boolean.toString(isRead));
        }
        var room = new Room();
        if (isRead) schema(metadata, catalog, schema, room, true);
        for (String name : others.subList(0, Math.min(others.size(), SCHEMAS_READ))) {
            emit("W", name);
            schema(metadata, catalog, name, room, false);
        }
        emit("D", Boolean.toString(room.rows > TABLES || others.size() > SCHEMAS_READ));
    }

    /** The tables and views of a schema, and the names of what else it has. */
    static void schema(DatabaseMetaData metadata, String catalog, String schema, Room room, boolean isCurrent) throws Exception {
        boolean postgres = isPostgres(metadata);
        String[] types = postgres ? new String[]{"TABLE", "BASE TABLE", "VIEW", "MATERIALIZED VIEW", "PARTITIONED TABLE"}
            : isClickHouse(metadata) ? new String[]{"TABLE", "BASE TABLE", "VIEW", "MATERIALIZED VIEW", "MEMORY TABLE", "LOG TABLE",
                "REMOTE TABLE", "DICTIONARY", "SYSTEM TABLE", "TEMPORARY TABLE"}
            : new String[]{"TABLE", "BASE TABLE", "VIEW"};
        // What the server keeps for itself is shown where its schema was asked for.
        if (!isCurrent) {
            types = java.util.Arrays.copyOf(types, types.length + 2);
            types[types.length - 2] = "SYSTEM TABLE";
            types[types.length - 1] = "SYSTEM VIEW";
        }
        // The name of the schema is a pattern here: in one with an underscore a driver looks into the schemas with another letter in that place as well.
        try (ResultSet tables = metadata.getTables(catalog, schema == null || schema.isEmpty() ? schema : exactPattern(metadata, schema), "%", types)) {
            while (room.rows <= TABLES && tables.next()) {
                if ((postgres || !isCurrent) && !nullText(schema).equals(nullText(tables.getString("TABLE_SCHEM")))) continue;
                if (++room.rows > TABLES) break;
                String tableCatalog = tables.getString("TABLE_CAT"), tableSchema = tables.getString("TABLE_SCHEM"),
                    name = tables.getString("TABLE_NAME"), kind = tables.getString("TABLE_TYPE");
                // The tree only needs a preview. Describe reads the full comment for DDL.
                String comment = room.remarks > 0 ? brief(field(tables, "REMARKS")) : null;
                if (comment != null && !comment.isEmpty() && (room.remarks -= 2 * comment.getBytes(StandardCharsets.UTF_8).length) >= 0)
                    emit("T", tableCatalog, tableSchema, name, kind, comment);
                else emit("T", tableCatalog, tableSchema, name, kind);
            }
        }
        // A routine never goes into the numbered list of tables that Open Data uses.
        String product = product(metadata);
        if (routineDriver(metadata) || product.equals("oracle") || product.equals("microsoft sql server")) {
            emit("V", Boolean.toString(routines(metadata, catalog, schema, SchemaNames.ofTree(isCurrent, room))));
            emit("Y", Boolean.toString(sequences(metadata, catalog, schema, SchemaNames.ofTree(isCurrent, room))));
            emit("TYPES", Boolean.toString(userTypes(metadata, catalog, schema, SchemaNames.ofTree(isCurrent, room))));
            // An older version without a list of these has none of them. Only one that breaks off is told.
            for (String kind : List.of("SYNONYM", "CONSTANT", "PACKAGE")) if (NAMES.containsKey(product + " " + kind) || product.startsWith("firebird") && kind.equals("PACKAGE")) {
                var names = SchemaNames.ofTree(isCurrent, room);
                emit(kind + "S", Boolean.toString(readNames(metadata, catalog, schema, kind, names) && names.rows > 0));
            }
        }
    }

    static String product(DatabaseMetaData metadata) throws SQLException { return nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT); }

    static boolean routineDriver(DatabaseMetaData metadata) throws SQLException {
        String product = nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT);
        return product.equals("h2") || product.equals("hsql database engine") || product.equals("postgresql") ||
            product.equals("apache derby") || product.startsWith("firebird") || product.equals("duckdb");
    }

    // Cap both the number and the wire size of optional rows, independently of the table limit.
    static final class SchemaNames {
        int rows;
        final int[] left;
        boolean partial, isTold;

        SchemaNames() { this(new int[]{ 512 * 1024 }); }
        SchemaNames(int[] left) { this.left = left; }
        /** Those of a tree have what stands behind a name there. A console has no use for that. */
        static SchemaNames ofTree(boolean isCurrent, Room room) {
            var names = isCurrent ? new SchemaNames() : new SchemaNames(room.names);
            names.isTold = true;
            return names;
        }

        boolean add(String type, String name, String specific) throws Exception { return add(type, name, specific, null); }
        boolean add(String type, String name, String specific, String detail) throws Exception {
            if (name == null || name.isEmpty()) return true;
            int size = name.getBytes(StandardCharsets.UTF_8).length;
            if (size > 1024 || name.indexOf('\0') >= 0) { partial = true; return true; }
            if (specific != null && (specific.getBytes(StandardCharsets.UTF_8).length > 1024 || specific.indexOf('\0') >= 0)) specific = null;
            left[0] -= 48 + 2 * (size + nullText(specific).getBytes(StandardCharsets.UTF_8).length);
            if (++rows > 5000 || left[0] < 0) { partial = true; return false; }
            if (detail == null || detail.isBlank() || detail.indexOf('\0') >= 0) { emit("B", type, name, specific); return true; }
            if (detail.length() > 200) detail = detail.substring(0, Character.isHighSurrogate(detail.charAt(198)) ? 198 : 199) + '\u2026';
            // The names go before what stands behind them.
            int more = 2 * detail.getBytes(StandardCharsets.UTF_8).length;
            if (left[0] - more < 128 * 1024) { emit("B", type, name, specific); return true; }
            left[0] -= more;
            emit("B", type, name, specific, detail);
            return true;
        }
    }

    static boolean routines(DatabaseMetaData metadata, String catalog, String schema) throws Exception { return routines(metadata, catalog, schema, new SchemaNames()); }
    static boolean sequences(DatabaseMetaData metadata, String catalog, String schema) throws Exception { return sequences(metadata, catalog, schema, new SchemaNames()); }
    static boolean userTypes(DatabaseMetaData metadata, String catalog, String schema) throws Exception { return userTypes(metadata, catalog, schema, new SchemaNames()); }

    // Both the catalog of Database Explorer and the console's metadata connection read one schema at a time.
    // A driver may support just one of these calls, or ignore a schema pattern altogether.
    static boolean routines(DatabaseMetaData metadata, String catalog, String schema, SchemaNames names) throws Exception {
        String product = nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT);
        boolean h2 = product.equals("h2"), firebird = product.startsWith("firebird");
        if (!firebird && nullText(schema).isEmpty()) return true;
        if (product.equals("duckdb")) {
            // The driver does not return user macros through getFunctions.
            try (var statement = metadata.getConnection().prepareStatement(
                "select function_name, function_type, string_agg('(' || array_to_string(parameters, ', ') || ')', ', ') from duckdb_functions() where database_name = ? and schema_name = ?" +
                " and not internal and function_type in ('macro', 'table_macro') group by function_name, function_type order by function_name, function_type limit 5001")) {
                statement.setString(1, catalog);
                statement.setString(2, schema);
                try (ResultSet found = statement.executeQuery()) {
                    // A macro with several forms is one object.
                    while (found.next() && names.add("table_macro".equals(found.getString(2)) ? "TABLE_FUNCTION" : "FUNCTION", found.getString(1), null, names.isTold ? found.getString(3) : null)) { }
                }
            } catch (Exception | LinkageError unsupported) { names.partial = true; }
            return names.partial;
        }
        if (NAMES.containsKey(product + " ROUTINE")) return readNames(metadata, catalog, schema, "ROUTINE", names);
        for (String kind : h2 ? List.of("PROCEDURE") : List.of("FUNCTION", "PROCEDURE")) {
            try {
                String pattern = firebird ? null : exactPattern(metadata, schema);
                try (ResultSet found = kind.equals("FUNCTION") ? metadata.getFunctions(catalog, pattern, "%") : metadata.getProcedures(catalog, pattern, "%")) {
                    Signatures told = null;
                    while (found.next()) {
                        if (!firebird && !schema.equals(found.getString(kind + "_SCHEM"))) continue;
                        // H2 lists aliases that return a value as procedures. A procedure of other engines can return rows.
                        String type = h2 && Integer.toString(DatabaseMetaData.procedureReturnsResult).equals(field(found, "PROCEDURE_TYPE")) ? "FUNCTION" : kind;
                        String name = found.getString(kind + "_NAME"), specific = field(found, "SPECIFIC_NAME");
                        if (told == null) told = names.isTold ? signatures(metadata, catalog, schema, pattern, kind.equals("FUNCTION")) : new Signatures();
                        if (!names.add(type, name, specific, told.of(specific == null ? name : specific))) return true;
                    }
                }
            } catch (Exception | LinkageError unsupported) { names.partial = true; }
        }
        return names.partial;
    }

    /** What stands behind the names of routines: (wanted: integer): text. A routine without arguments has no brackets. */
    static final class Signatures {
        private final java.util.HashMap<String, java.util.StringJoiner> given = new java.util.HashMap<>();
        private final java.util.HashMap<String, String> results = new java.util.HashMap<>();

        void argument(String routine, String mode, String name, String type) {
            given.computeIfAbsent(routine, unused -> new java.util.StringJoiner(", ", "(", ")")).add(mode + (nullText(name).isEmpty() ? "" : name + (nullText(type).isEmpty() ? "" : ": ")) + nullText(type));
        }
        void result(String routine, String type) { if (!nullText(type).isEmpty()) results.put(routine, type); }
        String of(String routine) {
            var arguments = given.get(routine);
            String result = results.get(routine);
            return (arguments == null ? "" : arguments.toString()) + (result == null ? "" : ": " + result);
        }
    }

    /** The arguments of all routines of a schema by their specific names, read once. The names are shown without them where the driver refuses. */
    static Signatures signatures(DatabaseMetaData metadata, String catalog, String schema, String pattern, boolean functions) {
        var told = new Signatures();
        optional(() -> {
            if (isPostgres(metadata)) {
                // In the words of PostgreSQL, which also tells what a function without a plain result returns.
                try (var statement = metadata.getConnection().prepareStatement("select p.proname || '_' || p.oid, a.mode, a.name, pg_catalog.format_type(a.type, null), pg_catalog.pg_get_function_result(p.oid) from pg_catalog.pg_proc p" +
                    " join pg_catalog.pg_namespace n on n.oid = p.pronamespace left join lateral (select k.type, k.at, coalesce(p.proargmodes[k.at], 'i') as mode, p.proargnames[k.at] as name" +
                    " from unnest(coalesce(p.proallargtypes, p.proargtypes::pg_catalog.oid[])) with ordinality k(type, at)) a on a.mode <> 't' where n.nspname = ? order by p.oid, a.at limit 20001")) {
                    statement.setQueryTimeout(5);
                    statement.setString(1, schema);
                    try (ResultSet found = statement.executeQuery()) {
                        while (found.next()) {
                            String routine = found.getString(1), mode = found.getString(2), result = found.getString(5);
                            // What a function gives back stands in its result already.
                            if (mode != null && !(mode.equals("o") && result != null)) told.argument(routine, mode.equals("o") ? "out " : mode.equals("b") ? "inout " : "", found.getString(3), found.getString(4));
                            told.result(routine, result);
                        }
                    }
                }
                return;
            }
            try (ResultSet found = functions ? metadata.getFunctionColumns(catalog, pattern, "%", "%") : metadata.getProcedureColumns(catalog, pattern, "%", "%")) {
                // Firebird, which has no schemas, tells what a procedure gives back before what it takes.
                boolean isOne = !metadata.supportsSchemasInTableDefinitions();
                var later = new ArrayList<String[]>();
                for (int rows = 0; rows < 20000 && found.next(); rows++) {
                    if (!isOne && !schema.equals(field(found, functions ? "FUNCTION_SCHEM" : "PROCEDURE_SCHEM"))) continue;
                    String specific = field(found, "SPECIFIC_NAME"), routine = specific == null ? found.getString(functions ? "FUNCTION_NAME" : "PROCEDURE_NAME") : specific, type = field(found, "TYPE_NAME");
                    // The numbers of the two calls differ from the third one on.
                    int mode = found.getInt("COLUMN_TYPE");
                    if (mode == (functions ? DatabaseMetaData.functionReturn : DatabaseMetaData.procedureColumnReturn)) told.result(routine, type);
                    else if (mode == (functions ? DatabaseMetaData.functionColumnResult : DatabaseMetaData.procedureColumnResult)) { if (functions) told.result(routine, "table"); }
                    else {
                        boolean isOut = mode == (functions ? DatabaseMetaData.functionColumnOut : DatabaseMetaData.procedureColumnOut);
                        if (isOne && isOut) later.add(new String[]{ routine, field(found, "COLUMN_NAME"), type });
                        else told.argument(routine, isOut ? "out " : mode == DatabaseMetaData.procedureColumnInOut ? "inout " : "", field(found, "COLUMN_NAME"), type);
                    }
                }
                for (String[] one : later) told.argument(one[0], "out ", one[1], one[2]);
            }
            // The driver of HSQLDB leaves out what a function returns.
            if (functions && product(metadata).equals("hsql database engine")) try (var statement = metadata.getConnection().prepareStatement(
                "select specific_name, data_type from information_schema.routines where routine_schema = ? and routine_type = 'FUNCTION'")) {
                statement.setString(1, schema);
                try (ResultSet found = statement.executeQuery()) { while (found.next()) told.result(found.getString(1), found.getString(2)); }
            }
        });
        return told;
    }
    /** The same from a list of the engine: routine, name, type, whether it is what the routine returns, whether it goes out. */
    static Signatures signatures(DatabaseMetaData metadata, String schema, String sql) {
        var told = new Signatures();
        optional(() -> {
            try (var statement = metadata.getConnection().prepareStatement(sql)) {
                optional(() -> statement.setQueryTimeout(5));
                statement.setMaxRows(20000);
                statement.setString(1, schema);
                try (ResultSet found = statement.executeQuery()) {
                    while (found.next()) {
                        if (found.getInt(4) == 1) told.result(found.getString(1), found.getString(3));
                        else told.argument(found.getString(1), found.getInt(5) == 1 ? "out " : "", found.getString(2), found.getString(3));
                    }
                }
            }
        });
        return told;
    }

    private static final String IN_SQL_SERVER = " join sys.schemas s on s.schema_id = o.schema_id where s.name = ?";
    /**
     * The names of a kind in a schema, and what stands behind each: a text, or for a sequence its start, step, first and last number; the kind of a routine. The second statement is for a version that refuses the first one.
     * JDBC has no list of these. Nothing here asks a sequence for a value, which would advance it. getUDTs often leaves out domains and enumerations.
     */
    static final java.util.Map<String, String[]> NAMES = java.util.Map.ofEntries(
        names("h2 SEQUENCE", "select sequence_name, start_value, increment, minimum_value, maximum_value from information_schema.sequences where sequence_schema = ? order by 1",
            "select sequence_name from information_schema.sequences where sequence_schema = ? order by 1"),
        names("h2 TYPE", "select domain_name from information_schema.domains where domain_schema = ? order by 1"),
        names("h2 SYNONYM", "select synonym_name, synonym_for_schema || '.' || synonym_for from information_schema.synonyms where synonym_schema = ? order by 1"),
        names("h2 CONSTANT", "select constant_name, data_type from information_schema.constants where constant_schema = ? and value_definition is not null order by 1",
            "select constant_name from information_schema.constants where constant_schema = ? order by 1"),
        names("hsql database engine SEQUENCE", "select sequence_name, start_value, increment, minimum_value, maximum_value from information_schema.sequences where sequence_schema = ? order by 1",
            "select sequence_name from information_schema.sequences where sequence_schema = ? order by 1"),
        names("hsql database engine TYPE", "select name from (select domain_schema, domain_name from information_schema.domains" +
            " union select user_defined_type_schema, user_defined_type_name from information_schema.user_defined_types) as kinds(owner_schema, name) where owner_schema = ? order by 1"),
        names("hsql database engine SYNONYM", "select synonym_name, object_schema || '.' || object_name from information_schema.system_synonyms where synonym_schema = ? order by 1"),
        names("apache derby SEQUENCE", "select q.sequencename, q.startvalue, q.increment, q.minimumvalue, q.maximumvalue from sys.syssequences q join sys.sysschemas s on s.schemaid = q.schemaid where s.schemaname = ? order by 1"),
        names("apache derby TYPE", "select a.alias from sys.sysaliases a join sys.sysschemas s on s.schemaid = a.schemaid where s.schemaname = ? and a.aliastype = 'A' order by 1"),
        names("apache derby SYNONYM", "select a.alias, cast(a.aliasinfo as varchar(1000)) from sys.sysaliases a join sys.sysschemas s on s.schemaid = a.schemaid where s.schemaname = ? and a.aliastype = 'S' order by 1"),
        names("duckdb SEQUENCE", "select sequence_name, start_value, increment_by, min_value, max_value from duckdb_sequences() where database_name = ? and schema_name = ? order by 1",
            "select sequence_name from duckdb_sequences() where database_name = ? and schema_name = ? order by 1"),
        names("duckdb TYPE", "select type_name from duckdb_types() where database_name = ? and schema_name = ? and not internal order by 1"),
        names("postgresql SEQUENCE", "select sequence_name, data_type from information_schema.sequences where sequence_schema = ? order by 1"),
        // PostgreSQL also has an implicit row type for every table, and generates array types for user types.
        names("postgresql TYPE", "select t.typname from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace" +
            " left join pg_catalog.pg_class c on c.oid = t.typrelid where n.nspname = ? and t.typisdefined" +
            " and (t.typtype in ('d','e','r','m') or (t.typtype = 'c' and c.relkind = 'c')) order by 1"),
        names("firebird SEQUENCE", "select trim(trailing from rdb$generator_name), rdb$initial_value, rdb$generator_increment, null, null from rdb$generators where coalesce(rdb$system_flag, 0) = 0 order by 1",
            "select trim(trailing from rdb$generator_name) from rdb$generators where coalesce(rdb$system_flag, 0) = 0 order by 1"),
        names("firebird TYPE", "select trim(trailing from rdb$field_name) from rdb$fields where coalesce(rdb$system_flag, 0) = 0 and rdb$field_name not starting with 'RDB$' order by 1"),
        names("firebird PACKAGE", "select trim(trailing from rdb$package_name) from rdb$packages where coalesce(rdb$system_flag, 0) = 0 order by 1"),
        // The driver of Oracle would name the members of packages among the routines.
        names("oracle ROUTINE", "select object_name, object_type from all_objects where owner = ? and object_type in ('FUNCTION', 'PROCEDURE') order by 1"),
        // Oracle does not tell the start of a sequence, and makes one of its own for an identity column.
        names("oracle SEQUENCE", "select sequence_name, null, to_char(increment_by), to_char(min_value), to_char(max_value) from all_sequences where sequence_owner = ? and sequence_name not like 'ISEQ$$\\_%' escape '\\' order by 1"),
        names("oracle TYPE", "select type_name from all_types where owner = ? and type_name not like 'SYS\\_PLSQL\\_%' escape '\\' and type_name not like 'SYSTP%' order by 1"),
        names("oracle SYNONYM", "select synonym_name, table_owner || nvl2(table_owner, '.', '') || table_name || nvl2(db_link, '@' || db_link, '') from all_synonyms where owner = ? order by 1"),
        names("oracle PACKAGE", "select object_name from all_objects where owner = ? and object_type = 'PACKAGE' order by 1"),
        names("microsoft sql server ROUTINE", "select o.name, case when o.type in ('P', 'PC') then 'PROCEDURE' when o.type in ('IF', 'TF', 'FT') then 'TABLE_FUNCTION' else 'FUNCTION' end from sys.objects o" + IN_SQL_SERVER +
            " and o.type in ('P', 'PC', 'FN', 'FS', 'IF', 'TF', 'FT') and o.is_ms_shipped = 0 order by 1"),
        names("microsoft sql server SEQUENCE", "select o.name, cast(o.start_value as varchar(40)), cast(o.increment as varchar(40)), cast(o.minimum_value as varchar(40)), cast(o.maximum_value as varchar(40)) from sys.sequences o" + IN_SQL_SERVER + " order by 1"),
        names("microsoft sql server TYPE", "select o.name from sys.types o" + IN_SQL_SERVER + " and o.is_user_defined = 1 order by 1"),
        names("microsoft sql server SYNONYM", "select o.name, o.base_object_name from sys.synonyms o" + IN_SQL_SERVER + " order by 1"));
    private static java.util.Map.Entry<String, String[]> names(String kind, String... statements) { return java.util.Map.entry(kind, statements); }
    private static final java.util.Map<String, String> ARGUMENTS = java.util.Map.of(
        "oracle", "select object_name, argument_name, lower(data_type), case when position = 0 then 1 else 0 end, case when in_out = 'OUT' then 1 else 0 end from all_arguments" +
            " where owner = ? and package_name is null and data_level = 0 and data_type is not null order by object_name, position",
        "microsoft sql server", "select o.name, p.name, type_name(p.user_type_id), case when p.parameter_id = 0 then 1 else 0 end, cast(p.is_output as int) from sys.parameters p join sys.objects o on o.object_id = p.object_id" + IN_SQL_SERVER + " order by o.name, p.parameter_id");

    static boolean sequences(DatabaseMetaData metadata, String catalog, String schema, SchemaNames names) throws Exception { return readNames(metadata, catalog, schema, "SEQUENCE", names); }
    static boolean userTypes(DatabaseMetaData metadata, String catalog, String schema, SchemaNames names) throws Exception { return readNames(metadata, catalog, schema, "TYPE", names); }

    static boolean readNames(DatabaseMetaData metadata, String catalog, String schema, String kind, SchemaNames names) throws Exception {
        String product = product(metadata);
        boolean firebird = product.startsWith("firebird"), duck = product.equals("duckdb");
        if (!firebird && nullText(schema).isEmpty()) return true;
        String[] statements = NAMES.get((firebird ? "firebird" : product) + " " + kind);
        if (statements == null) return names.partial = true;
        for (String sql : statements) {
            names.partial = false;
            try (var statement = metadata.getConnection().prepareStatement(sql)) {
                optional(() -> statement.setQueryTimeout(5));
                optional(() -> statement.setMaxRows(5001));
                if (duck) statement.setString(1, catalog);
                if (!firebird) statement.setString(duck ? 2 : 1, schema);
                try (ResultSet found = statement.executeQuery()) {
                    int width = names.isTold ? width(found) : 1;
                    Signatures told = null;
                    while (found.next()) {
                        String name = found.getString(1);
                        if (kind.equals("ROUTINE")) {
                            if (told == null) told = names.isTold ? signatures(metadata, schema, ARGUMENTS.get(product)) : new Signatures();
                            if (!names.add(found.getString(2), name, null, told.of(name))) break;
                        } else if (!names.add(kind, name, null, width == 1 ? null : width == 5 ? steps(found.getString(2), found.getString(3), found.getString(4), found.getString(5)) :
                            kind.equals("SYNONYM") ? "\u2192 " + target(schema, found.getString(2)) : found.getString(2))) break;
                    }
                }
            } catch (Exception | LinkageError unsupported) { names.partial = true; }
            if (names.rows > 0 || !names.partial) break;
        }
        return names.partial;
    }

    /** The number of columns of an answer. A driver that does not tell it still gives the names. */
    private static int width(ResultSet found) {
        try { return found.getMetaData().getColumnCount(); } catch (Exception | LinkageError unsupported) { return 1; }
    }

    /** A sequence behind its name: its start, or where it goes in other steps than one the first number, the step and the last number: 95-5..5. */
    static String steps(String start, String step, String min, String max) {
        if (step == null || step.equals("1")) return start;
        boolean isDown = step.startsWith("-");
        String first = isDown ? max : min, last = isDown ? min : max;
        return (first == null || isLimit(first) ? nullText(start) : first) + (isDown ? "" : "+") + step + (last == null || isLimit(last) ? "" : ".." + last);
    }
    private static boolean isLimit(String number) {
        return number.matches("-?\\d{19,}|-?9{18,}|-?214748364[78]|-?3276[78]|-?12[78]");
    }
    /** What a synonym stands for, without quotation marks and without the schema that both are in. */
    static String target(String schema, String text) {
        String plain = nullText(text).replaceAll("[\"\\[\\]]", "");
        return plain.startsWith(schema + ".") ? plain.substring(schema.length() + 1) : plain;
    }

    // The driver of PostgreSQL sends the schema of its URL before it learns the encoding of the database, which takes the bytes of letters outside
    // of ASCII for other ones then, or refuses them. A name in quotation marks with such letters is set once the connection stands.
    static Connection connectTo(Driver driver, String url, Properties properties) throws SQLException {
        var option = java.util.regex.Pattern.compile("([?&])currentSchema=(%22[^&]*%22)(?:&|$)").matcher(url);
        String schema = url.startsWith("jdbc:postgresql:") && option.find() ? java.net.URLDecoder.decode(option.group(2), StandardCharsets.UTF_8) : "";
        if (schema.chars().allMatch(letter -> letter < 128) || !schema.matches("\"(?:[^\"]|\"\")+\"")) return driver.connect(url, properties);
        Connection connection = driver.connect(option.replaceFirst("$1"), properties);
        if (connection == null) return null;
        try { connection.setSchema(schema.substring(1, schema.length() - 1).replace("\"\"", "\"")); return connection; }
        catch (SQLException error) { connection.close(); throw error; }
    }

    static String exactPattern(String escape, String text) {
        if (text.isEmpty()) return null;
        if (escape == null || escape.isEmpty()) return text;
        return text.replace(escape, escape + escape).replace("%", escape + "%").replace("_", escape + "_");
    }

    // HSQLDB compares a name without % and _ as it stands, so nothing in it is an escape there.
    static String exactPattern(DatabaseMetaData metadata, String text) throws SQLException {
        return text.matches("[^%_]+") && metadata.getDatabaseProductName().toLowerCase(Locale.ROOT).startsWith("hsql") ? text :
            exactPattern(metadata.getSearchStringEscape(), text);
    }

    static String nullText(String text) { return text == null ? "" : text; }

    interface Read { void run() throws Exception; }

    // What a driver does not know or the account may not see is left out; the columns are shown all the same.
    static void optional(Read read) { try { read.run(); } catch (Exception | LinkageError error) { } }

    static String field(ResultSet result, String name) { try { return result.getString(name); } catch (SQLException error) { return null; } }

    // HSQLDB can report IS_NULLABLE=YES and NULLABLE=columnNoNulls for a primary key.
    static String nullable(ResultSet column) throws SQLException {
        return Integer.toString(DatabaseMetaData.columnNoNulls).equals(field(column, "NULLABLE")) ? "NO" : column.getString("IS_NULLABLE");
    }

    static String brief(String text) { return text != null && text.length() > 1000 ? text.substring(0, 1000) : text; }

    // What a driver does not tell of a table, or tells wrongly: U index, name of the unique constraint behind it; Q column, how it is computed;
    // J index, its statement as the server writes it. A question takes the last of catalog, schema and table.
    private static final String COMPUTED = "select column_name, generation_expression from information_schema.columns where is_generated = 'ALWAYS'" +
        " and table_catalog = ? and table_schema = ? and table_name = ?";
    static final String[][] CATALOGS = {
        {"h2", "Q", COMPUTED}, {"hsql database engine", "Q", COMPUTED}, {"duckdb", "Q", COMPUTED},
        {"apache derby", "U", "select g.CONGLOMERATENAME, c.CONSTRAINTNAME from SYS.SYSCONSTRAINTS c join SYS.SYSKEYS k on k.CONSTRAINTID = c.CONSTRAINTID" +
            " join SYS.SYSCONGLOMERATES g on g.CONGLOMERATEID = k.CONGLOMERATEID join SYS.SYSTABLES t on t.TABLEID = c.TABLEID join SYS.SYSSCHEMAS s on s.SCHEMAID = t.SCHEMAID" +
            " where c.TYPE = 'U' and s.SCHEMANAME = ? and t.TABLENAME = ? order by c.CONSTRAINTNAME"},
        {"firebird", "Q", "select trim(trailing from r.RDB$FIELD_NAME), f.RDB$COMPUTED_SOURCE from RDB$RELATION_FIELDS r join RDB$FIELDS f on f.RDB$FIELD_NAME = r.RDB$FIELD_SOURCE" +
            " where f.RDB$COMPUTED_BLR is not null and r.RDB$RELATION_NAME = ?"},
        {"postgresql", "J", "select i.relname, pg_catalog.pg_get_indexdef(x.indexrelid) from pg_catalog.pg_index x join pg_catalog.pg_class i on i.oid = x.indexrelid" +
            " join pg_catalog.pg_class t on t.oid = x.indrelid join pg_catalog.pg_namespace n on n.oid = t.relnamespace where n.nspname = ? and t.relname = ?"}
    };

    static void untold(DatabaseMetaData metadata, String... place) throws Exception {
        String product = nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT);
        for (String[] catalog : CATALOGS) {
            if (!product.startsWith(catalog[0])) continue;
            try (var statement = metadata.getConnection().prepareStatement(catalog[2])) {
                optional(() -> statement.setQueryTimeout(5));
                int count = (int) catalog[2].chars().filter(sign -> sign == '?').count();
                for (int at = 1; at <= count; at++) statement.setString(at, place[place.length - count + at - 1]);
                try (ResultSet found = statement.executeQuery()) {
                    for (int rows = 0; rows < COLUMNS && found.next(); rows++) emit(catalog[1], found.getString(1), found.getString(2));
                }
            }
        }
    }

    // CHECK expressions and trigger events are not part of JDBC's table metadata. Bind the
    // exact schema and table names; even adjacent schemas can have identically named tables.
    static String tablePartQuery(String product, boolean checks) {
        if (product.equals("oracle")) {
            return checks ?
                "select constraint_name, search_condition from all_constraints where owner = ? and table_name = ? and constraint_type = 'C' order by constraint_name" :
                "select trigger_name, case when trigger_type like 'BEFORE%' then 'before' when trigger_type like 'AFTER%' then 'after' when trigger_type like 'INSTEAD%' then 'instead of' else 'compound' end," +
                " lower(trim(triggering_event)) from all_triggers where table_owner = ? and table_name = ? order by 1";
        }
        if (product.equals("microsoft sql server")) {
            String table = " join sys.objects t on t.object_id = c.PARENT join sys.schemas s on s.schema_id = t.schema_id";
            return checks ?
                "select c.name, c.definition from sys.check_constraints c" + table.replace("PARENT", "parent_object_id") + " where s.name = ? and t.name = ? order by 1" :
                "select c.name, case when c.is_instead_of_trigger = 1 then 'instead of' else 'after' end, lower(e.type_desc) from sys.triggers c" + table.replace("PARENT", "parent_id") +
                " join sys.trigger_events e on e.object_id = c.object_id where s.name = ? and t.name = ? order by 1, 3";
        }
        if (product.equals("h2") || product.equals("hsql database engine")) {
            return checks ?
                "select t.constraint_name, c.check_clause from information_schema.table_constraints t" +
                " join information_schema.check_constraints c on c.constraint_catalog = t.constraint_catalog" +
                " and c.constraint_schema = t.constraint_schema and c.constraint_name = t.constraint_name" +
                " where t.constraint_type = 'CHECK' and t.table_schema = ? and t.table_name = ? order by 1" :
                "select trigger_name, action_timing, event_manipulation from information_schema.triggers" +
                " where event_object_schema = ? and event_object_table = ? order by 1, 3";
        }
        if (product.equals("postgresql")) {
            String table = " join pg_catalog.pg_namespace n on n.oid = t.relnamespace where n.nspname = ? and t.relname = ?";
            return checks ?
                "select c.conname, pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c" +
                " join pg_catalog.pg_class t on t.oid = c.conrelid" + table + " and c.contype = 'c' order by 1" :
                "select g.tgname, case when (g.tgtype & 2) <> 0 then 'before' when (g.tgtype & 64) <> 0 then 'instead of' else 'after' end," +
                " concat_ws(' or ', case when (g.tgtype & 4) <> 0 then 'insert' end, case when (g.tgtype & 16) <> 0 then 'update' end," +
                " case when (g.tgtype & 8) <> 0 then 'delete' end, case when (g.tgtype & 32) <> 0 then 'truncate' end)" +
                " from pg_catalog.pg_trigger g join pg_catalog.pg_class t on t.oid = g.tgrelid" + table + " and not g.tgisinternal order by 1";
        }
        if (product.equals("apache derby")) {
            String table = " join SYS.SYSTABLES t on t.TABLEID = c.TABLEID join SYS.SYSSCHEMAS s on s.SCHEMAID = t.SCHEMAID" +
                " where s.SCHEMANAME = ? and t.TABLENAME = ? order by 1";
            return checks ?
                "select c.CONSTRAINTNAME, k.CHECKDEFINITION from SYS.SYSCONSTRAINTS c join SYS.SYSCHECKS k on k.CONSTRAINTID = c.CONSTRAINTID" + table :
                "select c.TRIGGERNAME, case when c.FIRINGTIME = 'B' then 'before' else 'after' end," +
                " case when c.EVENT = 'I' then 'insert' when c.EVENT = 'U' then 'update' else 'delete' end from SYS.SYSTRIGGERS c" + table;
        }
        if (product.startsWith("firebird")) {
            // A check has one system trigger for each event. Read the insert copy once.
            return checks ?
                "select trim(trailing from c.RDB$CONSTRAINT_NAME), g.RDB$TRIGGER_SOURCE from RDB$RELATION_CONSTRAINTS c" +
                " join RDB$CHECK_CONSTRAINTS k on k.RDB$CONSTRAINT_NAME = c.RDB$CONSTRAINT_NAME" +
                " join RDB$TRIGGERS g on g.RDB$TRIGGER_NAME = k.RDB$TRIGGER_NAME" +
                " where c.RDB$RELATION_NAME = ? and c.RDB$CONSTRAINT_TYPE = 'CHECK' and g.RDB$TRIGGER_TYPE = 1 order by 1" :
                "select trim(trailing from RDB$TRIGGER_NAME), RDB$TRIGGER_TYPE from RDB$TRIGGERS" +
                " where RDB$RELATION_NAME = ? and coalesce(RDB$SYSTEM_FLAG, 0) = 0 order by 1";
        }
        if (checks && product.equals("duckdb")) {
            // DuckDB derives a name even for an anonymous constraint. Do not add it to the DDL.
            return "select null, constraint_text from duckdb_constraints() where database_name = ? and schema_name = ?" +
                " and table_name = ? and constraint_type = 'CHECK' order by constraint_index";
        }
        return null;
    }

    static String firebirdEvent(int type) {
        // Three two-bit event slots precede the before/after flag, with the type numbered from one.
        String[] events = { "", "insert", "update", "delete" };
        var names = new java.util.StringJoiner(" or ");
        for (int n = (type + 1) >> 1; n > 0; n >>= 2) if ((n & 3) != 0) names.add(events[n & 3]);
        return names.toString();
    }

    static void tableParts(DatabaseMetaData metadata, String catalog, String schema, String object, boolean checks) throws Exception {
        String product = nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT);
        String sql = tablePartQuery(product, checks);
        if (sql == null) return;
        boolean firebird = product.startsWith("firebird"), partial = false;
        try (var statement = metadata.getConnection().prepareStatement(sql)) {
            optional(() -> statement.setQueryTimeout(5));
            optional(() -> statement.setMaxRows(501));
            int at = 1;
            if (product.equals("duckdb")) statement.setString(at++, catalog);
            if (!firebird) statement.setString(at++, schema);
            statement.setString(at, object);
            try (ResultSet found = statement.executeQuery()) {
                int left = 512 * 1024;
                for (int rows = 0; found.next(); rows++) {
                    if (rows >= 500) { partial = true; break; }
                    String name = found.getString(1), value, event = null;
                    if (checks) value = readText(found, 2);
                    else if (firebird) {
                        int type = found.getInt(2);
                        value = type % 2 == 1 ? "before" : "after";
                        event = firebirdEvent(type);
                    } else { value = found.getString(2); event = found.getString(3); }
                    // Oracle keeps NOT NULL as a check. The column says it already.
                    if (checks && product.equals("oracle") && nullText(value).matches("\"[^\"]+\" IS NOT NULL")) continue;
                    int bytes = nullText(name).getBytes(StandardCharsets.UTF_8).length;
                    int size = nullText(value).getBytes(StandardCharsets.UTF_8).length;
                    if (bytes > 1024 || nullText(name).indexOf('\0') >= 0 || size > CELL_BYTES || nullText(value).isBlank() ||
                            !checks && (bytes == 0 || nullText(event).isBlank() || event.length() > 128)) { partial = true; continue; }
                    left -= 48 + 2 * (bytes + size + nullText(event).getBytes(StandardCharsets.UTF_8).length);
                    if (left < 0) { partial = true; break; }
                    if (checks) emit("CHECK", name, value);
                    else emit("TRIGGER", name, value, event);
                }
            }
        } catch (Exception | LinkageError denied) { partial = true; }
        if (partial) emit("PARTIAL", checks ? "checks" : "triggers");
    }

    /** The rules of a table or a view of PostgreSQL: name, whether it stands instead of the event, event. The rule that makes a view is none of them. */
    static void rules(DatabaseMetaData metadata, String schema, String object) throws Exception {
        if (!isPostgres(metadata)) return;
        try (var statement = metadata.getConnection().prepareStatement("select r.rulename, r.is_instead, case r.ev_type when '2' then 'update' when '3' then 'insert' when '4' then 'delete' else 'select' end" +
            " from pg_catalog.pg_rewrite r join pg_catalog.pg_class t on t.oid = r.ev_class join pg_catalog.pg_namespace n on n.oid = t.relnamespace" +
            " where n.nspname = ? and t.relname = ? and r.rulename <> '_RETURN' order by 1")) {
            optional(() -> statement.setQueryTimeout(5));
            optional(() -> statement.setMaxRows(500));
            statement.setString(1, schema);
            statement.setString(2, object);
            try (ResultSet found = statement.executeQuery()) { while (found.next()) emit("RULE", found.getString(1), found.getBoolean(2) ? "instead of" : "also", found.getString(3)); }
        } catch (Exception | LinkageError denied) { emit("PARTIAL", "rules"); }
    }

    // The keys, foreign keys and indexes of one table: K place, name, column; X place, name, schema, table, column, its column, what happens to it when the
    // other row is changed and when it is deleted; N name, unique, column, condition.
    static void constraints(DatabaseMetaData metadata, String catalog, String schema, String object) throws Exception {
        String inCatalog = catalog.isEmpty() ? null : catalog, inSchema = schema.isEmpty() ? null : schema;
        optional(() -> {
            try (ResultSet keys = metadata.getPrimaryKeys(inCatalog, inSchema, object)) {
                for (int rows = 0; rows < 100 && keys.next(); rows++) emit("K", field(keys, "KEY_SEQ"), field(keys, "PK_NAME"), keys.getString("COLUMN_NAME"));
            }
        });
        optional(() -> {
            try (ResultSet links = metadata.getImportedKeys(inCatalog, inSchema, object)) {
                for (int rows = 0; rows < 500 && links.next(); rows++) emit("X", field(links, "KEY_SEQ"), field(links, "FK_NAME"), field(links, "PKTABLE_SCHEM"),
                    links.getString("PKTABLE_NAME"), links.getString("FKCOLUMN_NAME"), links.getString("PKCOLUMN_NAME"), field(links, "UPDATE_RULE"), field(links, "DELETE_RULE"));
            }
        });
        // Estimates are enough here: Oracle would otherwise collect statistics first.
        optional(() -> {
            try (ResultSet indexes = metadata.getIndexInfo(inCatalog, inSchema, object, false, true)) {
                for (int rows = 0; rows < 500 && indexes.next(); rows++) {
                    String name = indexes.getString("INDEX_NAME"), column = indexes.getString("COLUMN_NAME");
                    if (name != null && column != null) emit("N", name, Boolean.toString(!indexes.getBoolean("NON_UNIQUE")),
                        "D".equals(field(indexes, "ASC_OR_DESC")) ? column + " desc" : column, field(indexes, "FILTER_CONDITION"));
                }
            }
        });
        optional(() -> untold(metadata, catalog, schema, object));
        tableParts(metadata, catalog, schema, object, true);
        tableParts(metadata, catalog, schema, object, false);
        rules(metadata, schema, object);
    }

    // Query only the selected view. Never execute its body or send a fragment as a definition.
    static void viewText(DatabaseMetaData metadata, String catalog, String schema, String object) throws Exception {
        String product = nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT);
        String sql = switch (product) {
            case "h2", "hsql database engine" -> "select view_definition from information_schema.views where table_schema = ? and table_name = ?";
            case "postgresql" -> "select pg_catalog.pg_get_viewdef(t.oid) from pg_catalog.pg_class t" +
                " join pg_catalog.pg_namespace n on n.oid = t.relnamespace where n.nspname = ? and t.relname = ? and t.relkind in ('v','m')";
            case "apache derby" -> "select v.VIEWDEFINITION from SYS.SYSVIEWS v join SYS.SYSTABLES t on t.TABLEID = v.TABLEID" +
                " join SYS.SYSSCHEMAS s on s.SCHEMAID = t.SCHEMAID where s.SCHEMANAME = ? and t.TABLENAME = ?";
            case "duckdb" -> "select sql from duckdb_views() where database_name = ? and schema_name = ? and view_name = ? and not internal";
            default -> product.startsWith("firebird") ? "select RDB$VIEW_SOURCE from RDB$RELATIONS where RDB$RELATION_NAME = ?" : null;
        };
        if (sql == null) return;
        try (var statement = metadata.getConnection().prepareStatement(sql)) {
            optional(() -> statement.setQueryTimeout(5));
            int at = 1;
            if (product.equals("duckdb")) statement.setString(at++, catalog);
            if (!product.startsWith("firebird")) statement.setString(at++, schema);
            statement.setString(at, object);
            try (ResultSet found = statement.executeQuery()) {
                if (!found.next()) return;
                String value = readText(found, 1);
                if (value != null && !value.isBlank() && value.getBytes(StandardCharsets.UTF_8).length <= CELL_BYTES && !found.next()) emit("VIEW", value);
            }
        }
    }

    // The JDBC auto-increment flag alone cannot distinguish ALWAYS, BY DEFAULT and
    // serial columns. Read the declaration, never the next value of the generator.
    static void identities(DatabaseMetaData metadata, String schema, String object) throws Exception {
        String product = nullText(metadata.getDatabaseProductName()).toLowerCase(Locale.ROOT);
        boolean derby = product.equals("apache derby"), firebird = product.startsWith("firebird");
        String sql = switch (product) {
            case "h2", "hsql database engine", "postgresql" ->
                "select column_name, identity_generation, identity_start, identity_increment, identity_minimum, identity_maximum, identity_cycle" +
                " from information_schema.columns where table_schema = ? and table_name = ? and is_identity = 'YES'";
            case "apache derby" ->
                "select c.COLUMNNAME, c.COLUMNDEFAULT, c.AUTOINCREMENTSTART, c.AUTOINCREMENTINC, c.AUTOINCREMENTCYCLE" +
                " from SYS.SYSCOLUMNS c join SYS.SYSTABLES t on t.TABLEID = c.REFERENCEID join SYS.SYSSCHEMAS s on s.SCHEMAID = t.SCHEMAID" +
                " where s.SCHEMANAME = ? and t.TABLENAME = ? and c.AUTOINCREMENTINC is not null";
            default -> firebird ?
                "select trim(trailing from r.RDB$FIELD_NAME), r.RDB$IDENTITY_TYPE, g.RDB$INITIAL_VALUE, g.RDB$GENERATOR_INCREMENT" +
                " from RDB$RELATION_FIELDS r join RDB$GENERATORS g on g.RDB$GENERATOR_NAME = r.RDB$GENERATOR_NAME" +
                " where r.RDB$RELATION_NAME = ? and r.RDB$IDENTITY_TYPE is not null" : null;
        };
        if (sql == null) return;
        try (var statement = metadata.getConnection().prepareStatement(sql)) {
            optional(() -> statement.setQueryTimeout(5));
            if (!firebird) statement.setString(1, schema);
            statement.setString(firebird ? 1 : 2, object);
            try (ResultSet found = statement.executeQuery()) {
                for (int rows = 0; rows < COLUMNS && found.next(); rows++) {
                    String name = found.getString(1), mode = found.getString(2), start = found.getString(3), step = found.getString(4);
                    String low = null, high = null, cycle = "NO";
                    if (derby) {
                        mode = mode == null ? "ALWAYS" : "GENERATED_BY_DEFAULT".equals(mode) ? "BY DEFAULT" : null;
                        cycle = found.getBoolean(5) ? "YES" : "NO";
                    } else if (firebird) {
                        mode = "0".equals(mode) ? "ALWAYS" : "1".equals(mode) ? "BY DEFAULT" : null;
                    } else {
                        low = found.getString(5);
                        high = found.getString(6);
                        cycle = found.getString(7);
                    }
                    if (mode != null && start != null && step != null && (derby || firebird || low != null && high != null && cycle != null))
                        emit("IDENTITY", name, mode, start, step, low, high, cycle);
                }
            }
        }
    }

    // PostgreSQL 18 added virtual generated columns. COLUMN_DEF contains the
    // expression in both cases, but JDBC does not say which form was declared.
    static void generationModes(DatabaseMetaData metadata, String schema, String object, List<String> generated) throws Exception {
        if (generated.isEmpty() || !isPostgres(metadata) || metadata.getDatabaseMajorVersion() < 18) return;
        Map<String, String> modes = new HashMap<>();
        optional(() -> {
            try (var statement = metadata.getConnection().prepareStatement(
                "select a.attname, a.attgenerated from pg_catalog.pg_attribute a join pg_catalog.pg_class t on t.oid = a.attrelid" +
                " join pg_catalog.pg_namespace n on n.oid = t.relnamespace where n.nspname = ? and t.relname = ?" +
                " and a.attnum > 0 and not a.attisdropped and a.attgenerated in ('s', 'v')")) {
                optional(() -> statement.setQueryTimeout(5));
                statement.setString(1, schema);
                statement.setString(2, object);
                try (ResultSet found = statement.executeQuery()) {
                    for (int rows = 0; rows < COLUMNS && found.next(); rows++) modes.put(found.getString(1), found.getString(2));
                }
            }
        });
        for (String name : generated) {
            String mode = modes.get(name);
            if (!"s".equals(mode)) emit("GENERATION", name, "v".equals(mode) ? "virtual" : "unknown");
        }
    }

    static final class Comments {
        int left = 512 * 1024;
        boolean partial;
        String whole(String comment) {
            if (comment == null || comment.isEmpty()) return null;
            int bytes = comment.getBytes(StandardCharsets.UTF_8).length;
            if (bytes > CELL_BYTES || bytes * 2 > left || comment.indexOf('\0') >= 0) { partial = true; return null; }
            left -= bytes * 2;
            return comment;
        }
    }

    static void tableComment(DatabaseMetaData metadata, String catalog, String schema, String object, Comments comments) throws Exception {
        try (ResultSet found = metadata.getTables(catalog.isEmpty() ? null : catalog, exactPattern(metadata, schema), exactPattern(metadata, object), null)) {
            while (found.next()) {
                if (!object.equals(found.getString("TABLE_NAME")) || !catalog.equals(nullText(found.getString("TABLE_CAT"))) ||
                        !schema.equals(nullText(found.getString("TABLE_SCHEM")))) continue;
                String text = comments.whole(field(found, "REMARKS"));
                if (text != null) emit("COMMENT", text);
                return;
            }
        }
    }

    static void describe(DatabaseMetaData metadata, String catalog, String schema, String object, boolean view) throws Exception {
        int rows = 0;
        boolean automatic = false;
        List<String> generated = new ArrayList<>();
        Comments comments = new Comments();
        try (ResultSet columns = metadata.getColumns(catalog.isEmpty() ? null : catalog,
                exactPattern(metadata, schema), exactPattern(metadata, object), "%")) {
            while (columns.next()) {
                if (!object.equals(columns.getString("TABLE_NAME")) || !catalog.equals(nullText(columns.getString("TABLE_CAT"))) ||
                        !schema.equals(nullText(columns.getString("TABLE_SCHEM")))) continue;
                if (++rows > COLUMNS) break;
                // Some drivers give the default as a stream, which the columns after it would close.
                String name = columns.getString("COLUMN_NAME"), type = columns.getString("DATA_TYPE"), typeName = columns.getString("TYPE_NAME"),
                    size = columns.getString("COLUMN_SIZE"), digits = columns.getString("DECIMAL_DIGITS"), comment = field(columns, "REMARKS"), standard = field(columns, "COLUMN_DEF");
                emit("C", name, type, typeName, nullable(columns), size, digits);
                // A default and a condition go whole into the definition of the table, or not at all.
                String auto = field(columns, "IS_AUTOINCREMENT"), computed = field(columns, "IS_GENERATEDCOLUMN");
                if ("YES".equals(auto)) automatic = true;
                else if ("YES".equals(computed)) generated.add(name);
                emit("A", comments.whole(comment), standard, auto, computed);
            }
        }
        // A few engines have tables without columns, which must not be taken for one that was dropped meanwhile.
        if (rows == 0 && !isThere(metadata, catalog, schema, object)) emit("G", object);
        // Views can have indexes and triggers in their own right.
        constraints(metadata, catalog, schema, object);
        if (view) optional(() -> viewText(metadata, catalog, schema, object));
        else {
            if (automatic) optional(() -> identities(metadata, schema, object));
            optional(() -> generationModes(metadata, schema, object, generated));
        }
        if (rows > 0 && routineDriver(metadata)) optional(() -> tableComment(metadata, catalog, schema, object, comments));
        if (comments.partial) emit("PARTIAL", "comments");
        emit("D", Boolean.toString(rows > COLUMNS));
    }

    static boolean isThere(DatabaseMetaData metadata, String catalog, String schema, String object) throws SQLException {
        try (ResultSet tables = metadata.getTables(catalog.isEmpty() ? null : catalog, exactPattern(metadata, schema), exactPattern(metadata, object), null)) {
            while (tables.next()) if (object.equals(tables.getString("TABLE_NAME"))) return true;
        }
        return false;
    }

    static String readText(ResultSet result, int position) throws Exception {
        try (Reader reader = result.getCharacterStream(position)) {
            if (reader == null) return null;
            char[] buffer = new char[2048];
            var value = new StringBuilder();
            int count;
            while ((count = reader.read(buffer)) != -1) {
                if (value.length() + count > CELL_BYTES) throw new SQLException("Text cell limit", "RB001");
                value.append(buffer, 0, count);
            }
            return value.toString();
        } catch (SQLFeatureNotSupportedException absent) {
            // The driver of DuckDB has no streams.
            String value = result.getString(position);
            if (value != null && value.length() > CELL_BYTES) throw new SQLException("Text cell limit", "RB001");
            return value;
        }
    }

    static String cell(ResultSet result, int position, int type) throws Exception {
        switch (type) {
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> {
                try (var stream = result.getBinaryStream(position)) {
                    if (stream == null) return null;
                    byte[] bytes = stream.readNBytes(CELL_BYTES / 2);
                    if (bytes.length >= CELL_BYTES / 2) throw new SQLException("Binary cell limit", "RB001");
                    return "0x" + HexFormat.of().formatHex(bytes);
                } catch (SQLFeatureNotSupportedException absent) {
                    byte[] bytes = result.getBytes(position);
                    if (bytes != null && bytes.length >= CELL_BYTES / 2) throw new SQLException("Binary cell limit", "RB001");
                    return bytes == null ? null : "0x" + HexFormat.of().formatHex(bytes);
                }
            }
            case Types.CHAR, Types.VARCHAR, Types.LONGVARCHAR, Types.NCHAR, Types.NVARCHAR, Types.LONGNVARCHAR, Types.CLOB, Types.NCLOB -> {
                return readText(result, position);
            }
            default -> {
                return result.getString(position);
            }
        }
    }

    static void query(Connection connection, DatabaseMetaData metadata, String sql, int maxRows) throws Exception {
        readOnly(connection, metadata);
        try (Statement statement = isPostgres(metadata) ? connection.createStatement() : connection.prepareStatement(sql)) {
            statement.setQueryTimeout(8);
            statement.setMaxRows(maxRows + 1);
            synchronized (ACTIVE) {
                if (cancelled) throw new SQLException("Cancelled", "57014");
                ACTIVE.set(statement);
            }
            try (var result = statement instanceof PreparedStatement prepared ? prepared.executeQuery() : statement.executeQuery(sql)) {
                ResultSetMetaData columns = result.getMetaData();
                int width = columns.getColumnCount();
                if (width < 1 || width > MAX_COLUMNS) throw new SQLException("Column limit", "RB001");
                var types = new int[width];
                for (int i = 0; i < width; i++) {
                    int position = i + 1;
                    types[i] = columns.getColumnType(position);
                    emit("C", columns.getColumnLabel(position), String.valueOf(types[i]), columns.getColumnTypeName(position),
                        String.valueOf(columns.isNullable(position)), String.valueOf(columns.getPrecision(position)),
                        String.valueOf(columns.getScale(position)));
                }
                int rows = 0;
                while (result.next()) {
                    if (++rows > maxRows) break;
                    String[] values = new String[width];
                    for (int i = 0; i < width; i++) values[i] = cell(result, i + 1, types[i]);
                    emit("R", values);
                }
                emit("D", Boolean.toString(rows > maxRows));
            } finally { ACTIVE.set(null); }
        } finally { rollbackReadOnly(connection, metadata); }
    }

    private static SQLException planScope() {
        return new SQLException("Unsupported PostgreSQL plan scope", "RB006");
    }

    // Every name of PostgreSQL reaches a statement through here. The server keeps 63 bytes of one, which are no more than 63 characters.
    private static String quotedName(String value) throws SQLException {
        if (value.isEmpty() || value.indexOf('\0') >= 0 || value.codePointCount(0, value.length()) > 63) throw planScope();
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    // A database with one byte for each letter makes small ones also of the capital letters outside of A to Z in a name without quotation marks.
    private static void sameWithoutQuotes(Connection connection, String name) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement("SELECT (pg_catalog.parse_ident(?))[1]")) {
            statement.setQueryTimeout(5);
            statement.setString(1, name);
            try (ResultSet result = statement.executeQuery()) {
                if (!result.next() || !name.equals(result.getString(1))) throw new SQLException("The database reads this name differently", "RB013");
            }
        }
    }

    // The names are asked for as texts. To compare them with a name, some options of a URL let the server make one of them first, which cuts a long one.
    private static String planRelation(Connection connection, String schema, String table) throws Exception {
        String sql = """
            SELECT c.oid::text
            FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
            JOIN pg_catalog.pg_am am ON am.oid=c.relam
            WHERE n.nspname=?::pg_catalog.text AND c.relname=?::pg_catalog.text AND c.relkind='r' AND c.relpersistence='p'
              AND am.amname='heap' AND NOT c.relrowsecurity AND NOT c.relhasrules AND NOT c.relispartition
              AND pg_catalog.has_table_privilege(c.oid,'SELECT')
              AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_inherits i WHERE c.oid IN (i.inhrelid,i.inhparent))
              AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k WHERE k.conrelid=c.oid AND k.contype='c')
              AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_statistic_ext s WHERE s.stxrelid=c.oid AND s.stxexprs IS NOT NULL)
              AND NOT EXISTS (
                SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class ic ON ic.oid=i.indexrelid
                JOIN pg_catalog.pg_am ia ON ia.oid=ic.relam
                WHERE i.indrelid=c.oid AND (i.indpred IS NOT NULL OR i.indexprs IS NOT NULL OR ia.amname<>'btree'
                  OR EXISTS (SELECT 1 FROM pg_catalog.unnest(i.indclass::oid[]) k(oid)
                    JOIN pg_catalog.pg_opclass o ON o.oid=k.oid
                    WHERE o.opcnamespace<>'pg_catalog'::regnamespace OR o.oid>=16384)))
            """;
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setQueryTimeout(5);
            statement.setString(1, schema);
            statement.setString(2, table);
            try (ResultSet result = statement.executeQuery()) {
                if (!result.next()) throw planScope();
                return result.getString(1);
            }
        }
    }

    private static Map<String, String> planColumns(Connection connection, String relation) throws Exception {
        var columns = new HashMap<String, String>();
        try (PreparedStatement statement = connection.prepareStatement("""
            SELECT a.attname, CASE WHEN t.typnamespace='pg_catalog'::regnamespace AND t.typtype='b'
              AND t.oid<16384 AND a.attgenerated='' THEN t.typname END
            FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_type t ON t.oid=a.atttypid
            WHERE a.attrelid=?::pg_catalog.oid AND a.attnum>0 AND NOT a.attisdropped
            """)) {
            statement.setQueryTimeout(5);
            statement.setString(1, relation);
            try (ResultSet result = statement.executeQuery()) {
                while (result.next()) columns.put(result.getString(1), result.getString(2));
            }
        }
        return columns;
    }

    private static String planFingerprint(Connection connection, String relation, String query, String predicate) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement("""
            SELECT pg_catalog.jsonb_build_array(
              pg_catalog.current_database(), SESSION_USER, CURRENT_USER, pg_catalog.pg_postmaster_start_time(),
              r.oid, r.relnamespace, r.relfilenode, r.relowner, r.relacl, r.reloptions, r.reltablespace,
              (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attnum,a.attname,a.atttypid,a.atttypmod,
                  a.attcollation,a.attnotnull,a.attgenerated,a.attacl) ORDER BY a.attnum)
                FROM pg_catalog.pg_attribute a WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped),
              (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(i.indexrelid,x.relname,x.relfilenode,x.relam,
                  i.indisvalid,i.indisready,i.indislive,i.indisunique,i.indkey,i.indclass,i.indcollation,i.indoption)
                  ORDER BY i.indexrelid)
                FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid
                WHERE i.indrelid=r.oid))::text
            FROM pg_catalog.pg_class r WHERE r.oid=?::pg_catalog.oid
            """)) {
            statement.setQueryTimeout(5);
            statement.setString(1, relation);
            try (ResultSet result = statement.executeQuery()) {
                if (!result.next()) throw planScope();
                String observed = readText(result, 1);
                if (observed == null || result.next()) throw planScope();
                return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest((observed + "\n" + query + "\n" + predicate).getBytes(StandardCharsets.UTF_8)));
            }
        }
    }

    private static void lockPlanRelation(Statement setup, String qualified, boolean reviewed) throws SQLException {
        try {
            setup.execute("LOCK TABLE ONLY " + qualified + " IN " +
                (reviewed ? "SHARE UPDATE EXCLUSIVE" : "ACCESS SHARE") + " MODE NOWAIT");
        } catch (SQLException error) {
            if (reviewed && "42501".equals(error.getSQLState())) throw new SQLException("Measuring requires PostgreSQL MAINTAIN", "RB010");
            if (reviewed && "55P03".equals(error.getSQLState())) throw new SQLException("PostgreSQL relation is busy", "RB011");
            throw error;
        }
    }

    private static void postgresPlan(Connection connection, DatabaseMetaData metadata, String expectedSchema,
            String schema, String table, String project, String payload, String operation) throws Exception {
        boolean reviewed = !"plan".equals(operation), measured = "plan-measure".equals(operation);
        if (!isPostgres(metadata) || metadata.getDatabaseMajorVersion() < (reviewed ? 17 : 14) || !schema.equals(expectedSchema) ||
                schema.startsWith("pg_") || schema.equals("information_schema")) throw planScope();
        // The approved fingerprint and relation, the compared column and its value, and the names of the statement that only the server can read.
        String[] asked = payload.split("\\x00", -1);
        if (asked.length < 4) throw planScope();
        if (measured && (!asked[0].matches("[a-f0-9]{64}") || !asked[1].matches("[0-9]{1,10}"))) {
            throw new SQLException("Invalid PostgreSQL plan review", "RB009");
        }
        String filterColumn = asked[2], filterValue = asked[3], qualified = quotedName(schema) + "." + quotedName(table);
        boolean all = project.isEmpty(), filtered = !filterColumn.isEmpty();
        List<String> names = all ? List.of() : List.of(project.split("\\x00", -1));
        if (names.size() > 32 || new HashSet<>(names).size() != names.size()) throw planScope();
        var projections = new ArrayList<String>();
        for (String name : names) projections.add(quotedName(name));
        if (filtered ? !filterValue.matches("-?[0-9]{1,19}") : !filterValue.isEmpty()) throw planScope();
        String filterName = filtered ? quotedName(filterColumn) : "", predicate = filtered ? filterColumn + "=" + filterValue : "";

        readOnly(connection, metadata);
        try (Statement setup = connection.createStatement()) {
            setup.setQueryTimeout(5);
            setup.execute("SET LOCAL search_path=pg_catalog,pg_temp");
            setup.execute("SET LOCAL row_security=off");
            setup.execute("SET LOCAL constraint_exclusion=off");
            if (reviewed) {
                setup.execute("SET LOCAL statement_timeout='8s'");
                setup.execute("SET LOCAL lock_timeout='1s'");
                setup.execute("SET LOCAL idle_in_transaction_session_timeout='10s'");
                setup.execute("SET LOCAL application_name='Rocketbrain PostgreSQL Plan'");
            }
            for (int i = 4; i < asked.length; i++) sameWithoutQuotes(connection, asked[i]);
            String relation = planRelation(connection, schema, table);
            lockPlanRelation(setup, qualified, reviewed);
            if (!relation.equals(planRelation(connection, schema, table)) || measured && !relation.equals(asked[1])) {
                if (measured) throw new SQLException("PostgreSQL plan relation changed", "RB009");
                throw planScope();
            }
            final var columns = planColumns(connection, relation);
            if (all ? columns.isEmpty() || columns.containsValue(null) : names.stream().anyMatch(name -> columns.get(name) == null)) {
                throw planScope();
            }
            if (reviewed && (columns.size() > 128 || columns.containsValue(null))) throw planScope();
            String type = filtered ? columns.get(filterColumn) : "";
            if (filtered && (type == null || !List.of("int2", "int4", "int8").contains(type))) throw planScope();
            String query = "SELECT " +
                (all ? "*" : String.join(", ", projections)) + " FROM ONLY " + qualified +
                (filtered ? " WHERE " + filterName + " OPERATOR(pg_catalog.=) ?::pg_catalog." + type : "");
            String fingerprint = reviewed ? planFingerprint(connection, relation, query, predicate) : "";
            if (measured && !fingerprint.equals(asked[0])) throw new SQLException("PostgreSQL plan evidence changed", "RB009");
            String sql = (measured ? "EXPLAIN (ANALYZE TRUE, BUFFERS TRUE, TIMING TRUE, SUMMARY TRUE, VERBOSE TRUE, COSTS TRUE, FORMAT JSON) " :
                "EXPLAIN (ANALYZE FALSE, VERBOSE TRUE, COSTS TRUE, FORMAT JSON) ") + query;
            String document;
            try (PreparedStatement statement = connection.prepareStatement(sql)) {
                statement.setQueryTimeout(8);
                if (filtered) {
                    try {
                        switch (type) {
                            case "int2" -> statement.setShort(1, Short.parseShort(filterValue));
                            case "int4" -> statement.setInt(1, Integer.parseInt(filterValue));
                            case "int8" -> statement.setLong(1, Long.parseLong(filterValue));
                        }
                    } catch (NumberFormatException invalid) { throw planScope(); }
                }
                synchronized (ACTIVE) {
                    if (cancelled) throw new SQLException("Cancelled", "57014");
                    ACTIVE.set(statement);
                }
                try (ResultSet result = statement.executeQuery()) {
                    if (!result.next()) throw planScope();
                    document = readText(result, 1);
                    if (document == null || result.next()) throw planScope();
                } finally { ACTIVE.set(null); }
            }
            if (!relation.equals(planRelation(connection, schema, table))) throw planScope();
            if (reviewed) {
                if (!fingerprint.equals(planFingerprint(connection, relation, query, predicate))) {
                    throw new SQLException("PostgreSQL plan evidence changed", "RB009");
                }
                emit("P", metadata.getDatabaseProductVersion(), relation, fingerprint, query, document);
            } else emit("P", metadata.getDatabaseProductVersion(), relation, document);
        } finally { connection.rollback(); }
    }

    private static final class PostgresGrid {
        private record Field(String name, String type, boolean nullable, int number, int typeModifier) { }
        private record Grid(String relation, List<Field> fields) { }
        private static final List<String> INTEGERS = List.of("int2", "int4", "int8");
        private static final int ROWS = 100;

        private static SQLException scope() { return new SQLException("Unsupported PostgreSQL grid scope", "RB007"); }
        private static SQLException stale() { return new SQLException("PostgreSQL grid snapshot changed", "RB008"); }

        private static Grid inspect(Connection connection, String schema, String table) throws Exception {
            String relation;
            try { relation = planRelation(connection, schema, table); }
            catch (SQLException error) {
                if ("RB006".equals(error.getSQLState())) throw scope();
                throw error;
            }
            try (PreparedStatement guard = connection.prepareStatement("""
                SELECT NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t WHERE t.tgrelid=r.oid)
                  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=r.oid AND NOT a.attisdropped AND a.attgenerated<>'')
                FROM pg_catalog.pg_class r WHERE r.oid=?::pg_catalog.oid
                """)) {
                guard.setQueryTimeout(5);
                guard.setString(1, relation);
                try (ResultSet result = guard.executeQuery()) {
                    if (!result.next() || !result.getBoolean(1)) throw scope();
                }
            }

            String primary;
            try (PreparedStatement key = connection.prepareStatement("""
                SELECT a.attname FROM pg_catalog.pg_index i
                JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0]
                WHERE i.indrelid=?::pg_catalog.oid AND i.indisprimary AND i.indisvalid
                  AND i.indnkeyatts=1 AND i.indimmediate AND a.attnotnull
                """)) {
                key.setQueryTimeout(5);
                key.setString(1, relation);
                try (ResultSet result = key.executeQuery()) {
                    if (!result.next()) throw scope();
                    primary = result.getString(1);
                }
            }

            Field identity = null;
            var fields = new ArrayList<Field>();
            try (PreparedStatement columns = connection.prepareStatement("""
                SELECT a.attname,t.typname,NOT a.attnotnull,a.attidentity,a.attnum,a.atttypmod
                FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_type t ON t.oid=a.atttypid
                WHERE a.attrelid=?::pg_catalog.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated=''
                  AND t.typnamespace='pg_catalog'::regnamespace AND t.oid<16384 AND t.typtype='b'
                  AND t.typname IN ('int2','int4','int8','text','varchar')
                ORDER BY a.attnum
                """)) {
                columns.setQueryTimeout(5);
                columns.setString(1, relation);
                try (ResultSet result = columns.executeQuery()) {
                    while (result.next()) {
                        String name = result.getString(1), type = result.getString(2);
                        var field = new Field(name, type, result.getBoolean(3), result.getInt(5), result.getInt(6));
                        if (name.equals(primary) && INTEGERS.contains(type)) identity = field;
                        else if (!name.equals(primary) && result.getString(4).isEmpty()) fields.add(field);
                    }
                }
            }
            if (identity == null || fields.isEmpty() || fields.size() >= MAX_COLUMNS) throw scope();
            fields.addFirst(identity);
            return new Grid(relation, fields);
        }

        private static void configure(Statement statement) throws SQLException {
            statement.setQueryTimeout(5);
            statement.execute("SET LOCAL search_path=pg_catalog,pg_temp");
            statement.execute("SET LOCAL row_security=off");
            statement.execute("SET LOCAL constraint_exclusion=off");
        }

        private static void activate(Statement statement) throws SQLException {
            synchronized (ACTIVE) {
                if (cancelled) throw new SQLException("Cancelled", "57014");
                ACTIVE.set(statement);
            }
        }

        private static void read(Connection connection, DatabaseMetaData metadata, String schema, String table,
                String qualified) throws Exception {
            readOnly(connection, metadata);
            try (Statement statement = connection.createStatement()) {
                configure(statement);
                Grid before = inspect(connection, schema, table);
                statement.execute("LOCK TABLE ONLY " + qualified + " IN ACCESS SHARE MODE NOWAIT");
                Grid grid = inspect(connection, schema, table);
                if (!before.equals(grid)) throw stale();
                var projection = new ArrayList<String>();
                for (Field field : grid.fields()) projection.add(quotedName(field.name()));
                emit("G", grid.relation());
                for (Field field : grid.fields()) emit("F", field.name(), field.type(), Boolean.toString(field.nullable()),
                    Integer.toString(field.number()), Integer.toString(field.typeModifier()));
                activate(statement);
                try (ResultSet result = statement.executeQuery("SELECT xmin::pg_catalog.text, " + String.join(", ", projection) +
                        " FROM ONLY " + qualified + " ORDER BY " + projection.getFirst() + " LIMIT " + (ROWS + 1))) {
                    int rows = 0;
                    while (result.next()) {
                        if (++rows > ROWS) break;
                        String[] values = new String[grid.fields().size() + 1];
                        for (int i = 0; i < values.length; i++) values[i] = readText(result, i + 1);
                        emit("R", values);
                    }
                    emit("D", Boolean.toString(rows > ROWS));
                } finally { ACTIVE.set(null); }
                if (!grid.equals(inspect(connection, schema, table))) throw stale();
            } finally { connection.rollback(); }
        }

        private static String nullable(String present, String value) throws SQLException {
            if ("1".equals(present) && value.getBytes(StandardCharsets.UTF_8).length <= 8192) return value;
            if ("0".equals(present) && value.isEmpty()) return null;
            throw scope();
        }

        private static void update(Connection connection, String schema, String table, String qualified,
                String fieldName, String encoded) throws Exception {
            String[] review = encoded.split("\\x00", -1);
            if (review.length != 14 || !review[0].matches("[0-9]{1,10}") || !review[1].matches("[0-9]{1,10}")) throw scope();
            String original = nullable(review[7], review[8]), replacement = nullable(review[9], review[10]);
            if (Objects.equals(original, replacement)) throw scope();
            connection.setAutoCommit(false);
            boolean committed = false;
            try (Statement setup = connection.createStatement()) {
                configure(setup);
                try (ResultSet setting = setup.executeQuery("SHOW transaction_read_only")) {
                    if (!setting.next() || !"off".equals(setting.getString(1))) throw scope();
                }
                // SHARE ROW EXCLUSIVE blocks writers, schema changes and concurrent index builds while the reviewed row is checked.
                setup.execute("LOCK TABLE ONLY " + qualified + " IN SHARE ROW EXCLUSIVE MODE NOWAIT");
                Grid grid = inspect(connection, schema, table);
                Field identity = grid.fields().getFirst();
                if (!grid.relation().equals(review[0]) || !identity.name().equals(review[2]) || !identity.type().equals(review[3]) ||
                        !Integer.toString(identity.number()).equals(review[11]) ||
                        identity.name().equals(fieldName)) throw stale();
                Field field = grid.fields().stream().filter(item -> item.name().equals(fieldName)).findFirst().orElseThrow(PostgresGrid::stale);
                if (!field.type().equals(review[5]) || !Boolean.toString(field.nullable()).equals(review[6]) ||
                        !Integer.toString(field.number()).equals(review[12]) || !Integer.toString(field.typeModifier()).equals(review[13]) ||
                        (!field.nullable() && (original == null || replacement == null))) throw stale();
                String quoted = quotedName(fieldName), primary = quotedName(identity.name());
                String sql = "UPDATE ONLY " + qualified + " SET " + quoted + "=?::pg_catalog." + field.type() +
                    " WHERE " + primary + " OPERATOR(pg_catalog.=) ?::pg_catalog." + identity.type() +
                    " AND xmin::pg_catalog.text=? AND " + quoted +
                    "::pg_catalog.text COLLATE pg_catalog.\"C\" IS NOT DISTINCT FROM ?::pg_catalog.text" +
                    " RETURNING " + primary + "::pg_catalog.text, " + quoted + "::pg_catalog.text";
                try (PreparedStatement statement = connection.prepareStatement(sql)) {
                    statement.setQueryTimeout(5);
                    statement.setString(1, replacement);
                    statement.setString(2, review[4]);
                    statement.setString(3, review[1]);
                    statement.setString(4, original);
                    activate(statement);
                    try (ResultSet result = statement.executeQuery()) {
                        if (!result.next() || !review[4].equals(result.getString(1)) ||
                                !Objects.equals(replacement, result.getString(2)) || result.next()) throw stale();
                    } finally { ACTIVE.set(null); }
                }
                synchronized (ACTIVE) {
                    if (cancelled) throw new SQLException("Cancelled", "57014");
                }
                connection.commit();
                committed = true;
                emit("U", review[4], replacement);
            } finally {
                if (!committed) connection.rollback();
            }
        }

        static void run(Connection connection, DatabaseMetaData metadata, String expectedSchema, String schema, String table,
                String field, String encoded, boolean writing) throws Exception {
            if (!isPostgres(metadata) || metadata.getDatabaseMajorVersion() < 14 || !schema.equals(expectedSchema) ||
                    schema.startsWith("pg_") || schema.equals("information_schema")) throw scope();
            String qualified = quotedName(schema) + "." + quotedName(table);
            if (writing) update(connection, schema, table, qualified, field, encoded);
            else read(connection, metadata, schema, table, qualified);
        }
    }

    // The SQLSTATE, the number and the sentence of a failure. JDBC0 says that it did not come from a database at all.
    static void failed(Throwable error) throws Exception {
        Throwable shown = error;
        for (int deep = 0; deep < 10 && !(shown instanceof SQLException) && shown.getCause() != null; deep++) shown = shown.getCause();
        String state = "JDBC0", number = "0";
        var text = new StringBuilder();
        if (shown instanceof SQLException refused) {
            String observed = refused.getSQLState();
            state = observed != null && observed.matches("[A-Z0-9]{5}") ? observed : null;
            number = String.valueOf(refused.getErrorCode());
            int more = 0;
            for (SQLException next = refused; next != null && more < 6; next = next.getNextException(), more++) added(text, next);
            // A driver may only say that the attempt failed; the reason is in the cause.
            more = 0;
            for (Throwable cause = refused.getCause(); cause != null && more < 6; cause = cause.getCause(), more++) added(text, cause);
        } else text.append(shown);
        emit("E", state, number, text.isEmpty() ? null : text.length() > 4000 ? text.substring(0, 4000) : text.toString());
    }

    private static void added(StringBuilder text, Throwable failure) {
        String said = failure.getMessage();
        if (said == null || said.isBlank() || text.indexOf(said) >= 0) return;
        text.append(text.isEmpty() ? "" : "\n").append(failure instanceof SQLException ? said : failure.toString());
    }

    public static void main(String[] args) {
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        try (var ignored = new PrintStream(OutputStream.nullOutputStream())) {
            System.setOut(ignored);
            System.setErr(ignored);
            if (!PROTOCOL.equals(in.readLine())) throw new Exception("Protocol mismatch");
            String sha = input(in), className = input(in), url = input(in), user = input(in), password = input(in);
            String operation = input(in), sql = input(in), catalog = input(in), schema = input(in), object = input(in);
            int maxRows = Integer.parseInt(input(in)), count = Integer.parseInt(input(in));
            if (maxRows < 1 || maxRows > 500) throw new Exception("Invalid row limit");
            if (count < 0 || count > 6) throw new Exception("Dependency count invalid");
            List<String> hashes = new ArrayList<>();
            for (int i = 0; i < count; i++) hashes.add(input(in));
            String expectedDatabase = input(in), expectedSchema = input(in), logLevel = input(in);
            String noAuth = input(in);
            if (!"0".equals(noAuth) && !"1".equals(noAuth)) throw new Exception("Authentication mode invalid");
            observeCancel(in);
            Path jar = Path.of("driver.jar").toAbsolutePath();
            verifyJar(jar, sha);
            List<Path> artifacts = new ArrayList<>();
            artifacts.add(jar);
            for (int i = 0; i < count; i++) {
                Path library = Path.of("library-" + i + ".jar").toAbsolutePath();
                verifyJar(library, hashes.get(i));
                artifacts.add(library);
            }
            configureDriverLog(className, logLevel);
            try (var loader = new DriverLoader(artifacts)) {
                if (!loader.declaresDriver(className)) throw new SQLException("Driver class is not in primary JAR", "RB004");
                Thread.currentThread().setContextClassLoader(loader);
                Class<? extends Driver> type = Class.forName(className, false, loader).asSubclass(Driver.class);
                if (type.getClassLoader() != loader) throw new SQLException("Driver class ownership", "RB004");
                Driver driver = type.getConstructor().newInstance();
                var properties = new Properties();
                if ("0".equals(noAuth)) {
                    properties.setProperty("user", user);
                    properties.setProperty("password", password);
                }
                if (!logLevel.isEmpty() && className.equals("com.mysql.cj.jdbc.Driver")) {
                    properties.setProperty("logger", "com.mysql.cj.log.Jdk14Logger");
                    properties.setProperty("profileSQL", "true");
                    if (logLevel.equals("FINEST")) properties.setProperty("traceProtocol", "true");
                }
                try (Connection connection = connectTo(driver, url, properties)) {
                    if (connection == null) throw new SQLException("Driver rejected this URL", "08001");
                    DatabaseMetaData metadata = connection.getMetaData();
                    if (!expectedDatabase.isEmpty() && (!isPostgres(metadata) || !expectedDatabase.equals(connection.getCatalog()) ||
                            !expectedSchema.equals(connection.getSchema()))) throw new SQLException("PostgreSQL connection scope changed", "RB005");
                    switch (operation) {
                        case "catalog" -> catalog(connection, metadata, sql);
                        case "describe", "describeView" -> describe(metadata, catalog, schema, object, operation.equals("describeView"));
                        case "query" -> query(connection, metadata, sql, maxRows);
                        case "plan", "plan-review", "plan-measure" -> postgresPlan(connection, metadata, expectedSchema,
                            catalog, schema, object, sql, operation);
                        case "grid-read", "grid-update" -> PostgresGrid.run(connection, metadata, expectedSchema,
                            catalog, schema, object, sql, "grid-update".equals(operation));
                        default -> throw new Exception("Protocol operation invalid");
                    }
                }
            }
        } catch (Exception | LinkageError error) {
            try { failed(error); }
            catch (Exception ignored) { }
            System.exit(1);
        }
    }
}
