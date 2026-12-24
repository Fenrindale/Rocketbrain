'use strict';

// The worker of one JDBC data source. The process lives while a console of the source is open and holds a connection for each
// of them. It runs every statement its user writes, with commit, rollback and cancel. Database Explorer reads through the same
// process, since H2, HSQLDB and Derby let one process open their files. The class loader of the approved JARs and the readers
// of Database Explorer come from the one-shot worker.
const oneShot = require('../jdbc-worker-source.json');
const marker = '    public static void main(String[] args) {';
const boundary = oneShot.indexOf(marker);
if (boundary < 0) throw Error('The JDBC worker entry point changed.');

// Those readers write to the output of their own process. Here they answer the request of their thread.
const reader = '    static void emit(String tag, String... fields) throws Exception {\n';
if (!oneShot.slice(0, boundary).includes(reader)) throw Error('The JDBC worker output changed.');

module.exports = oneShot.slice(0, boundary).replace(reader, () => reader + '        if (REPORT.get() != null) { say(REPORT.get(), "=", tag, fields); return; }\n') + String.raw`
    private static final String LIVE = "RBLIVE1";
    private static final int CLIP = 512 * 1024;
    private static final int RESULTS = 100;
    private static final Object OUT = new Object();
    private static final ThreadLocal<String> REPORT = new ThreadLocal<>();

    private static final class Live {
        final Connection connection;
        final java.util.concurrent.ExecutorService worker;
        volatile Statement running;
        volatile boolean stopped;
        boolean dirty, lent;
        // The statement whose rows are fetched in parts.
        Statement kept;
        ResultSet reading;
        int[] types;
        String[] names;
        Live(Connection connection, java.util.concurrent.ExecutorService worker) { this.connection = connection; this.worker = worker; }
        boolean automatic() { return maybe(connection::getAutoCommit, true); }
    }

    private static void say(String id, String tag, String... fields) {
        var line = new StringBuilder(LIVE).append('\t').append(id).append('\t').append(tag);
        for (String field : fields) {
            line.append('\t');
            if (field == null) line.append('-');
            else line.append(Base64.getEncoder().encodeToString(field.getBytes(StandardCharsets.UTF_8)));
        }
        synchronized (OUT) { WIRE.println(line); }
    }

    private static void say(String id, String tag, String first, String[] rest) {
        String[] all = new String[rest.length + 1];
        all[0] = first;
        System.arraycopy(rest, 0, all, 1, rest.length);
        say(id, tag, all);
    }

    private static String plain(String field) {
        return new String(Base64.getDecoder().decode(field), StandardCharsets.UTF_8);
    }

    private static void problem(String id, Throwable error) {
        Throwable shown = error;
        while (!(shown instanceof SQLException) && shown.getCause() != null && shown.getCause() != shown) shown = shown.getCause();
        if (!(shown instanceof SQLException)) shown = error;
        var text = new StringBuilder(shown.getMessage() == null ? shown.getClass().getSimpleName() : shown.getMessage());
        String state = null, code = "0";
        if (shown instanceof SQLException failed) {
            state = failed.getSQLState(); code = String.valueOf(failed.getErrorCode());
            int more = 0;
            for (SQLException next = failed.getNextException(); next != null && more < 5; next = next.getNextException(), more++)
                if (next.getMessage() != null && text.indexOf(next.getMessage()) < 0) text.append('\n').append(next.getMessage());
        }
        say(id, "E", state, code, text.length() > 16384 ? text.substring(0, 16384) : text.toString());
    }

    private interface Reading<T> { T get() throws Exception; }
    private static <T> T maybe(Reading<T> reading, T otherwise) {
        try { return reading.get(); } catch (Exception | LinkageError ignored) { return otherwise; }
    }

    private static void state(Live live, String id) {
        Connection connection = live.connection;
        boolean open = maybe(() -> !connection.isClosed(), false);
        boolean auto = live.automatic();
        if (auto) live.dirty = false;
        say(id, "S", Boolean.toString(open), Boolean.toString(auto), Boolean.toString(live.dirty), Boolean.toString(maybe(connection::isReadOnly, false)),
            String.valueOf(maybe(connection::getTransactionIsolation, 0)), maybe(connection::getCatalog, null), maybe(connection::getSchema, null));
    }

    private static String clipped(String value) { return clipped(value, CLIP); }

    private static String clipped(String value, int most) { return value != null && value.length() > most ? value.substring(0, most) : value; }

    // One more than a grid takes, so that a value that is longer is told from one that just fits.
    private static String shown(ResultSet row, int at, int type, String typeName) throws Exception { return shown(row, at, type, typeName, CLIP + 2); }

    /** Says a row of a grid, and behind it the places of the values of which it has only the beginning. */
    private static void row(String id, String[] values, int[] types) {
        var cut = new StringBuilder();
        for (int i = 0; i < values.length; i++) {
            int most = switch (types[i]) { case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> CLIP + 2; default -> CLIP; };
            if (values[i] == null || values[i].length() <= most) continue;
            values[i] = values[i].substring(0, most);
            cut.append(cut.isEmpty() ? "" : " ").append(i);
        }
        say(id, "R", values);
        if (!cut.isEmpty()) say(id, "K", cut.toString());
    }

    private static String shown(ResultSet row, int at, int type, String typeName, int most) throws Exception {
        switch (type) {
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> {
                try (var stream = row.getBinaryStream(at)) {
                    return stream == null ? null : "0x" + HexFormat.of().formatHex(stream.readNBytes(most / 2));
                }
            }
            case Types.CLOB, Types.NCLOB, Types.LONGVARCHAR, Types.LONGNVARCHAR -> {
                try (Reader reader = row.getCharacterStream(at)) {
                    if (reader == null) return null;
                    char[] part = new char[8192];
                    var text = new StringBuilder();
                    for (int count; text.length() < most && (count = reader.read(part)) != -1;) text.append(part, 0, count);
                    return clipped(text.toString(), most);
                }
            }
            case Types.BOOLEAN, Types.BIT -> {
                if (type == Types.BOOLEAN || typeName != null && typeName.toLowerCase(Locale.ROOT).startsWith("bool")) {
                    boolean value = row.getBoolean(at);
                    return row.wasNull() ? null : Boolean.toString(value);
                }
                return clipped(row.getString(at), most);
            }
            default -> {
                try { return clipped(row.getString(at), most); }
                catch (SQLException refused) {
                    Object value = row.getObject(at);
                    return value == null ? null : clipped(String.valueOf(value), most);
                }
            }
        }
    }

    private static void heads(String id, ResultSetMetaData about, int[] types, String[] names) throws Exception {
        for (int i = 0; i < types.length; i++) {
            int at = i + 1;
            types[i] = about.getColumnType(at);
            names[i] = maybe(() -> about.getColumnTypeName(at), "");
            say(id, "C", about.getColumnLabel(at), String.valueOf(types[i]), names[i], String.valueOf(maybe(() -> about.isNullable(at), 2)),
                String.valueOf(maybe(() -> about.getPrecision(at), 0)), String.valueOf(maybe(() -> about.getScale(at), 0)),
                maybe(() -> about.getTableName(at), ""), maybe(() -> about.getSchemaName(at), ""), maybe(() -> about.getColumnName(at), ""));
        }
    }

    private static void rows(Live live, String id, ResultSet result, int skip, int maxRows, long maxBytes) throws Exception {
        ResultSetMetaData about = result.getMetaData();
        int width = about.getColumnCount();
        int[] types = new int[width];
        String[] names = new String[width];
        heads(id, about, types, names);
        int count = 0;
        long bytes = 0;
        boolean more = false;
        if (skip < 0) {
            // The last rows: everything is read, and only the end is kept.
            java.util.ArrayDeque<String[]> kept = new java.util.ArrayDeque<>();
            for (; !live.stopped && result.next(); count++) {
                String[] values = new String[width];
                for (int i = 0; i < width; i++) { values[i] = shown(result, i + 1, types[i], names[i]); bytes += size(values[i]); }
                kept.add(values);
                while (kept.size() > maxRows || kept.size() > 1 && bytes > maxBytes) for (String value : kept.remove()) bytes -= size(value);
            }
            for (String[] values : kept) row(id, values, types);
            say(id, "Z", "false", String.valueOf(count - kept.size()));
            return;
        }
        while (!live.stopped && result.next()) {
            if (count++ < skip) continue;
            if (count - skip > maxRows || bytes > maxBytes) { more = true; break; }
            String[] values = new String[width];
            for (int i = 0; i < width; i++) { values[i] = shown(result, i + 1, types[i], names[i]); bytes += size(values[i]); }
            row(id, values, types);
        }
        say(id, "Z", Boolean.toString(more));
    }

    // A statement that stays open while its rows are fetched in parts, so that a table of any size can be exported or copied.
    private static void cursor(Live live, String id, String sql) throws Exception {
        leave(live);
        Connection connection = live.connection;
        // PostgreSQL gives its rows in parts only inside a transaction.
        live.lent = connection.getAutoCommit() && maybe(() -> { connection.setAutoCommit(false); return true; }, false);
        Statement statement = connection.createStatement();
        live.kept = statement;
        maybe(() -> { statement.setEscapeProcessing(false); return true; }, false);
        // The driver of MySQL reads everything at once unless it is asked for single rows this way.
        boolean single = String.valueOf(maybe(() -> connection.getMetaData().getDriverName(), "")).startsWith("MySQL");
        maybe(() -> { statement.setFetchSize(single ? Integer.MIN_VALUE : 1000); return true; }, false);
        live.running = statement;
        try {
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            live.reading = statement.executeQuery(sql);
        } finally { live.running = null; }
        say(id, "X");
        ResultSetMetaData about = live.reading.getMetaData();
        live.types = new int[about.getColumnCount()];
        live.names = new String[live.types.length];
        heads(id, about, live.types, live.names);
    }

    private static void next(Live live, String id, int maxRows, long maxBytes) throws Exception {
        if (live.reading == null) throw new SQLException("The statement was closed.");
        long bytes = 0;
        live.running = live.kept;
        try {
            for (int count = 0; count < maxRows && bytes < maxBytes; count++) {
                if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
                if (!live.reading.next()) { leave(live); say(id, "Z", "false"); return; }
                String[] values = new String[live.types.length];
                for (int i = 0; i < values.length; i++) { values[i] = shown(live.reading, i + 1, live.types[i], live.names[i], Integer.MAX_VALUE - 1); bytes += size(values[i]); }
                say(id, "R", values);
            }
        } finally { live.running = null; }
        say(id, "Z", "true");
    }

    private static void leave(Live live) {
        ResultSet reading = live.reading;
        Statement kept = live.kept;
        live.reading = null;
        live.kept = null;
        if (reading != null) maybe(() -> { reading.close(); return true; }, false);
        if (kept != null) maybe(() -> { kept.close(); return true; }, false);
        if (live.lent) maybe(() -> { live.connection.rollback(); live.connection.setAutoCommit(true); return true; }, false);
        live.lent = false;
    }

    private static int size(String value) { return value == null ? 4 : value.length(); }

    private static void warnings(String id, java.sql.SQLWarning first) {
        int count = 0;
        for (java.sql.SQLWarning next = first; next != null && count < 200; next = next.getNextWarning(), count++)
            say(id, "W", next.getSQLState(), String.valueOf(next.getErrorCode()), clipped(String.valueOf(next.getMessage())));
    }

    private static void execute(Live live, String id, String sql, int skip, int maxRows, long maxBytes) throws Exception {
        Connection connection = live.connection;
        maybe(() -> { connection.clearWarnings(); return true; }, false);
        try (Statement statement = connection.createStatement()) {
            // Braces and colons belong to the database, not to JDBC.
            maybe(() -> { statement.setEscapeProcessing(false); return true; }, false);
            if (skip >= 0) maybe(() -> { statement.setMaxRows(skip + maxRows + 1); return true; }, false);
            live.running = statement;
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            if (!live.automatic()) live.dirty = true;
            boolean hasRows = statement.execute(sql);
            say(id, "X");
            for (int turn = 0; turn < RESULTS; turn++) {
                if (hasRows) {
                    try (ResultSet result = statement.getResultSet()) { if (result != null) rows(live, id, result, skip, maxRows, maxBytes); }
                } else {
                    long count = maybe(statement::getLargeUpdateCount, -2L);
                    if (count == -2) count = statement.getUpdateCount();
                    if (count == -1) break;
                    say(id, "U", String.valueOf(count));
                }
                try { hasRows = statement.getMoreResults(); }
                catch (java.sql.SQLFeatureNotSupportedException single) { break; }
            }
            warnings(id, maybe(statement::getWarnings, null));
        } finally {
            live.running = null;
            warnings(id, maybe(connection::getWarnings, null));
        }
    }

    private static void list(String id, ResultSet found, String column, String other) throws Exception {
        try (found) {
            for (int count = 0; count < 5000 && found.next(); count++) say(id, "N", found.getString(column), other == null ? null : maybe(() -> found.getString(other), null));
        }
    }

    // A driver that fetches ten rows at a time needs minutes for a large schema.
    private static ResultSet many(ResultSet found) {
        maybe(() -> { found.setFetchSize(1000); return true; }, false);
        return found;
    }

    // The tables of Database Explorer and of completion. A null schema means every schema.
    private static void tables(String id, Connection connection, String catalog, String schema, int limit) throws Exception {
        DatabaseMetaData about = connection.getMetaData();
        java.util.Set<String> kept = new HashSet<>();
        try (ResultSet found = about.getTableTypes()) {
            while (found.next()) {
                String type = found.getString(1);
                if (type != null && !type.contains("INDEX") && !type.contains("SEQUENCE") && !type.equals("TYPE")) kept.add(type.trim());
            }
        } catch (SQLException ignored) { }
        int count = 0;
        try (ResultSet found = many(about.getTables(catalog, schema, "%", kept.isEmpty() ? null : kept.toArray(String[]::new)))) {
            while (found.next()) {
                if (++count > limit) break;
                say(id, "T", found.getString("TABLE_CAT"), found.getString("TABLE_SCHEM"), found.getString("TABLE_NAME"), found.getString("TABLE_TYPE"),
                    maybe(() -> found.getString("REMARKS"), null));
            }
        }
        say(id, "Z", Boolean.toString(count > limit));
    }

    private static void columns(String id, Connection connection, String catalog, String schema, String table, int limit) throws Exception {
        DatabaseMetaData about = connection.getMetaData();
        String escape = maybe(about::getSearchStringEscape, null);
        int count = 0;
        try (ResultSet found = many(about.getColumns(catalog, schema == null ? null : exactPattern(escape, schema), table == null ? "%" : exactPattern(escape, table), "%"))) {
            while (found.next()) {
                if (++count > limit) break;
                say(id, "F", found.getString("TABLE_CAT"), found.getString("TABLE_SCHEM"), found.getString("TABLE_NAME"), found.getString("COLUMN_NAME"),
                    found.getString("DATA_TYPE"), found.getString("TYPE_NAME"), found.getString("COLUMN_SIZE"), found.getString("DECIMAL_DIGITS"),
                    found.getString("IS_NULLABLE"), maybe(() -> found.getString("COLUMN_DEF"), null),
                    maybe(() -> found.getString("IS_AUTOINCREMENT"), null), maybe(() -> found.getString("IS_GENERATEDCOLUMN"), null));
            }
        }
        say(id, "Z", Boolean.toString(count > limit));
    }

    private static void keys(String id, Connection connection, String catalog, String schema, String table) throws Exception {
        try (ResultSet found = connection.getMetaData().getPrimaryKeys(catalog, schema, table)) {
            for (int count = 0; count < 100 && found.next(); count++) say(id, "N", found.getString("COLUMN_NAME"));
        }
    }

    // Foreign keys: "I" rows lead out of the table, "X" rows come from others that point at it.
    private static void links(String id, Connection connection, String catalog, String schema, String table, boolean incoming) throws Exception {
        DatabaseMetaData about = connection.getMetaData();
        try (ResultSet found = about.getImportedKeys(catalog, schema, table)) {
            for (int count = 0; count < 500 && found.next(); count++) say(id, "L", "I", found.getString("KEY_SEQ"), maybe(() -> found.getString("FK_NAME"), null),
                found.getString("PKTABLE_CAT"), found.getString("PKTABLE_SCHEM"), found.getString("PKTABLE_NAME"), found.getString("FKCOLUMN_NAME"), found.getString("PKCOLUMN_NAME"));
        }
        if (!incoming) return;
        try (ResultSet found = about.getExportedKeys(catalog, schema, table)) {
            for (int count = 0; count < 2000 && found.next(); count++) say(id, "L", "X", found.getString("KEY_SEQ"), maybe(() -> found.getString("FK_NAME"), null),
                found.getString("FKTABLE_CAT"), found.getString("FKTABLE_SCHEM"), found.getString("FKTABLE_NAME"), found.getString("PKCOLUMN_NAME"), found.getString("FKCOLUMN_NAME"));
        }
    }

    private static String present(String text) { return text.isEmpty() ? null : text; }

    // What Database Explorer reads: the same readers, rows and limits as in the one-shot worker.
    private static void report(String id, Connection connection, String[] fields) throws Exception {
        REPORT.set(id);
        try {
            DatabaseMetaData metadata = connection.getMetaData();
            switch (fields[0]) {
                case "catalog" -> catalog(connection, metadata);
                case "describe" -> describe(metadata, fields[1], fields[2], fields[3]);
                case "query" -> query(connection, metadata, fields[1], Integer.parseInt(fields[2]));
                default -> throw new SQLException("Unknown report");
            }
        } finally { REPORT.remove(); }
    }

    private static void act(Live live, String id, String operation, String[] fields) throws Exception {
        Connection connection = live.connection;
        switch (operation) {
            case "report" -> report(id, connection, fields);
            case "tables" -> tables(id, connection, present(fields[0]), present(fields[1]), Integer.parseInt(fields[2]));
            case "columns" -> columns(id, connection, present(fields[0]), present(fields[1]), present(fields[2]), Integer.parseInt(fields[3]));
            case "keys" -> keys(id, connection, present(fields[0]), present(fields[1]), fields[2]);
            case "links" -> links(id, connection, present(fields[0]), present(fields[1]), fields[2], "1".equals(fields[3]));
            case "run" -> execute(live, id, fields[0], Integer.parseInt(fields[1]), Integer.parseInt(fields[2]), Long.parseLong(fields[3]));
            case "cursor" -> cursor(live, id, fields[0]);
            case "next" -> next(live, id, Integer.parseInt(fields[0]), Long.parseLong(fields[1]));
            case "leave" -> leave(live);
            case "commit" -> { if (!connection.getAutoCommit()) connection.commit(); live.dirty = false; }
            case "rollback" -> { if (!connection.getAutoCommit()) connection.rollback(); live.dirty = false; }
            case "autocommit" -> { connection.setAutoCommit("1".equals(fields[0])); live.dirty = false; }
            case "readonly" -> connection.setReadOnly("1".equals(fields[0]));
            case "isolation" -> connection.setTransactionIsolation(Integer.parseInt(fields[0]));
            case "schema" -> connection.setSchema(fields[0]);
            case "catalog" -> connection.setCatalog(fields[0]);
            case "schemas" -> list(id, connection.getMetaData().getSchemas(), "TABLE_SCHEM", "TABLE_CATALOG");
            case "catalogs" -> list(id, connection.getMetaData().getCatalogs(), "TABLE_CAT", null);
            case "state" -> { }
            default -> throw new SQLException("Unknown console request");
        }
    }

    private static Live connect(Driver driver, ClassLoader loader, String id, String[] fields) throws Exception {
        var properties = new Properties();
        if ("0".equals(fields[3])) {
            properties.setProperty("user", fields[1]);
            properties.setProperty("password", fields[2]);
        }
        Connection connection = driver.connect(fields[0], properties);
        if (connection == null) throw new SQLException("The driver does not accept this URL.", "08001");
        try {
            if ("1".equals(fields[5])) connection.setReadOnly(true);
            // ClickHouse has no transactions and refuses to leave auto-commit.
            if ("0".equals(fields[4])) maybe(() -> { connection.setAutoCommit(false); return true; }, false);
            else if (!maybe(connection::getAutoCommit, true)) connection.setAutoCommit(true);
            DatabaseMetaData about = connection.getMetaData();
            say(id, "O", about.getDatabaseProductName(), about.getDatabaseProductVersion(), about.getDriverName(), about.getDriverVersion(),
                maybe(about::getIdentifierQuoteString, ""), Boolean.toString(maybe(about::supportsTransactions, true)));
            return new Live(connection, thread(loader));
        } catch (Throwable error) { maybe(() -> { connection.close(); return true; }, false); throw error; }
    }

    private static java.util.concurrent.ExecutorService thread(ClassLoader loader) {
        return java.util.concurrent.Executors.newSingleThreadExecutor(task -> {
            var thread = new Thread(task, "console");
            thread.setDaemon(true);
            thread.setContextClassLoader(loader);
            return thread;
        });
    }

    // A console that goes away leaves nothing half done on the server.
    private static void end(Live live) {
        maybe(() -> { if (!live.connection.getAutoCommit()) live.connection.rollback(); return true; }, false);
        maybe(() -> { live.connection.close(); return true; }, false);
        live.worker.shutdown();
    }

    private static void stop(Live live) {
        live.stopped = true;
        Statement active = live.running;
        if (active != null) new Thread(() -> maybe(() -> { active.cancel(); return true; }, false)).start();
    }

    public static void main(String[] args) {
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        var quiet = new PrintStream(OutputStream.nullOutputStream());
        System.setOut(quiet);
        System.setErr(quiet);
        var all = new java.util.concurrent.ConcurrentHashMap<String, Live>();
        try {
            if (!LIVE.equals(in.readLine())) throw new Exception("Protocol mismatch");
            String sha = input(in), className = input(in);
            int count = Integer.parseInt(input(in));
            if (count < 0 || count > 6) throw new Exception("Dependency count invalid");
            List<Path> artifacts = new ArrayList<>();
            Path jar = Path.of("driver.jar").toAbsolutePath();
            verifyJar(jar, sha);
            artifacts.add(jar);
            for (int i = 0; i < count; i++) {
                Path library = Path.of("library-" + i + ".jar").toAbsolutePath();
                verifyJar(library, input(in));
                artifacts.add(library);
            }
            var loader = new DriverLoader(artifacts);
            if (!loader.declaresDriver(className)) throw new SQLException("The driver class is not in the chosen JAR.");
            Thread.currentThread().setContextClassLoader(loader);
            Driver driver = Class.forName(className, false, loader).asSubclass(Driver.class).getConstructor().newInstance();
            say("0", "D");
            var opening = java.util.concurrent.Executors.newCachedThreadPool(task -> {
                var thread = new Thread(task, "connect");
                thread.setDaemon(true);
                thread.setContextClassLoader(loader);
                return thread;
            });
            for (String line; (line = in.readLine()) != null;) {
                String[] part = line.split("\t", -1);
                String id = part[0], operation = part[1], name = part[2];
                if ("bye".equals(operation)) break;
                String[] fields = new String[part.length - 3];
                for (int i = 0; i < fields.length; i++) fields[i] = plain(part[i + 3]);
                if ("open".equals(operation)) {
                    opening.submit(() -> {
                        try { Live live = connect(driver, loader, id, fields); all.put(name, live); state(live, id); }
                        catch (Throwable error) { problem(id, error); }
                        say(id, "D");
                    });
                    continue;
                }
                Live live = all.get(name);
                if ("cancel".equals(operation)) { if (live != null) stop(live); continue; }
                if (live == null) { problem(id, new SQLException("The connection is closed.", "08003")); say(id, "D"); continue; }
                if ("close".equals(operation)) { stop(live); all.remove(name); live.worker.submit(() -> { end(live); say(id, "D"); }); continue; }
                live.worker.submit(() -> {
                    live.stopped = false;
                    try { act(live, id, operation, fields); }
                    catch (Throwable error) { problem(id, error); }
                    state(live, id);
                    say(id, "D");
                });
            }
            var close = new Thread(() -> { for (Live live : all.values()) { stop(live); end(live); } });
            close.start();
            close.join(3000);
            // An embedded Derby database is closed by its driver, not by the last connection.
            if (className.equals("org.apache.derby.jdbc.EmbeddedDriver"))
                maybe(() -> { driver.connect("jdbc:derby:;shutdown=true", new Properties()); return true; }, false);
        } catch (Throwable error) {
            problem("0", error);
            say("0", "D");
        }
        Runtime.getRuntime().halt(0);
    }
}
`;
