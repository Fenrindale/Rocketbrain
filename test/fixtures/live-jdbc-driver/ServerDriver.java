package fixture;

import java.io.ByteArrayInputStream;
import java.io.StringReader;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.Driver;
import java.sql.DriverPropertyInfo;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.logging.Logger;

/**
 * Test-only driver with a small server behind it. The product in its URL, jdbc:fixture:<product>, decides how the server treats transactions, a cancel
 * and read-only connections, each the way the real engine and its driver answered. INSERT adds a row, ROWS counts them, WRONG fails, DEADLOCK fails and
 * takes the transaction with it, WAIT runs until it is cancelled and COUNT gives a row every few milliseconds, whether it is cancelled or not. OPEN counts
 * the transactions of all connections. With ;slow behind the product a statement takes its time to be made. With ;log=file the end of a connection and of
 * the process is written there.
 */
public final class ServerDriver implements Driver {
    public enum Phase { IDLE, OPEN, FAILED }
    /** What the driver of PostgreSQL tells of the transaction. */
    public interface Told { Phase getTransactionState(); }
    /** The same at the driver of MySQL. */
    public interface Session { Server getServerSession(); }
    public interface Server { boolean inTransactionOnServer(); }
    public interface Talking { Session getSession(); }

    private record Column(String name, int type, String typeName) { Column(String name, int type) { this(name, type, null); } }
    private record Answer(List<Column> columns, List<Object[]> rows, int count) { }
    // A value that a driver refuses to read.
    private record Refused(Exception error) { }

    private static final Map<String, List<String>> KEPT = new ConcurrentHashMap<>();
    private static final List<Line> LINES = new java.util.concurrent.CopyOnWriteArrayList<>();
    private static final java.util.concurrent.atomic.AtomicInteger NUMBER = new java.util.concurrent.atomic.AtomicInteger(700);

    private static <T> T proxy(InvocationHandler handler, Class<?>... types) {
        @SuppressWarnings("unchecked") T made = (T) Proxy.newProxyInstance(ServerDriver.class.getClassLoader(), types, handler);
        return made;
    }

    private static Object nothing(Class<?> type) {
        if (type == boolean.class) return false;
        if (type == int.class) return 0;
        return type == long.class ? (Object) 0L : null;
    }

    private static Answer one(String name, int type, Object value) {
        List<Object[]> rows = new ArrayList<>();
        rows.add(new Object[] { value });
        return new Answer(List.of(new Column(name, type)), rows, -1);
    }

    private static Answer changed(int count) { return new Answer(null, null, count); }

    private static final class Line {
        final String product;
        final List<String> kept, waiting = new ArrayList<>();
        final boolean slow;
        final java.nio.file.Path log;
        // The driver's own view, and what the server knows.
        boolean auto = true, readOnly, setting, dead, closed, byHand;
        volatile Phase phase = Phase.IDLE;
        String schema = "main";
        int transaction = NUMBER.incrementAndGet();
        volatile CountDownLatch cancelled = new CountDownLatch(1);

        Line(String place) {
            String[] parts = place.split(";", 2);
            product = parts[0];
            slow = place.endsWith(";slow");
            log = place.contains(";log=") ? java.nio.file.Path.of(place.substring(place.indexOf(";log=") + 5)) : null;
            kept = KEPT.computeIfAbsent(product, name -> new java.util.concurrent.CopyOnWriteArrayList<>());
            LINES.add(this);
        }
        void note(String text) {
            if (log == null) return;
            try { java.nio.file.Files.writeString(log, text + "\n", java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (java.io.IOException ignored) { }
        }
        boolean is(String name) { return product.equals(name); }
        // One failed statement takes back the whole transaction at these.
        boolean isStrict() { return is("PostgreSQL") || is("DuckDB"); }

        void begin() { phase = Phase.OPEN; transaction = NUMBER.incrementAndGet(); }
        void end(boolean keep) {
            // The servers answer the COMMIT of a failed transaction without an error.
            if (keep && phase != Phase.FAILED) kept.addAll(waiting);
            waiting.clear();
            phase = Phase.IDLE;
        }
        // The driver of DuckDB sends BEGIN itself, and its server refuses the end of a transaction that is not there.
        void finish(boolean keep) throws SQLException {
            if (is("DuckDB")) {
                if (phase == Phase.IDLE) throw new SQLException("cannot " + (keep ? "commit" : "rollback") + " - no transaction is active");
                end(keep);
                if (!auto) begin();
            } else end(keep);
            // Only a BEGIN by hand gives auto-commit back.
            if (byHand) { auto = true; byHand = false; }
        }
        void autocommit(boolean on) throws SQLException {
            if (on == auto) return;
            if (on) { auto = true; finish(true); }
            else {
                if (is("DuckDB")) { if (phase != Phase.IDLE) throw new SQLException("cannot start a transaction within a transaction"); begin(); }
                auto = false;
            }
        }
        /** Every statement comes by here, also a question of the driver: outside auto-commit it begins a transaction. */
        void use() throws SQLException {
            if (dead) throw new SQLException("connection exception: closed", "08503", -1353);
            if (phase == Phase.FAILED) throw new SQLException("current transaction is aborted" + (is("DuckDB") ? ": TransactionContext Error: Current transaction is aborted" : ""), is("DuckDB") ? null : "25P02");
            if (!auto && phase == Phase.IDLE && !is("DuckDB")) begin();
        }
        SQLException fail(SQLException error) {
            if (phase == Phase.OPEN && isStrict()) { phase = Phase.FAILED; waiting.clear(); }
            return error;
        }

        Answer run(String text) throws SQLException {
            String[] parts = text.replaceAll("(?s)/\\*.*?\\*/|--[^\\n]*", " ").trim().split("\\s*;\\s*");
            if (parts.length > 1) { Answer last = null; for (String part : parts) last = run(part); return last; }
            String sql = parts[0];
            boolean ends = sql.equals("COMMIT") || sql.equals("ROLLBACK");
            if (ends && isStrict()) {
                if (is("DuckDB") && phase == Phase.IDLE) throw new SQLException("cannot commit - no transaction is active");
                end(sql.equals("COMMIT"));
                return changed(0);
            }
            if (sql.equals("OPEN")) return one("open", Types.INTEGER, String.valueOf(LINES.stream().filter(line -> line.product.equals(product) && line.phase != Phase.IDLE).count()));
            if (sql.equals("BEGIN") || sql.equals("BEGIN TRANSACTION")) {
                if (dead) use();
                if (is("H2") && auto) { auto = false; byHand = true; }
                else if (phase != Phase.IDLE) throw fail(new SQLException("cannot start a transaction within a transaction"));
                begin();
                return changed(0);
            }
            use();
            if (ends) { end(sql.equals("COMMIT")); if (byHand) { auto = true; byHand = false; } return changed(0); }
            try { return answer(sql, text); } catch (SQLException error) { throw fail(error); }
        }

        Answer answer(String sql, String text) throws SQLException {
            if (sql.startsWith("INSERT ")) {
                if (setting || is("Firebird") && readOnly) throw new SQLException("cannot execute INSERT in a read-only transaction", "25006");
                (phase == Phase.OPEN ? waiting : kept).add(sql.substring(7));
                return changed(1);
            }
            switch (sql) {
                case "ROWS": return one("rows", Types.INTEGER, String.valueOf(kept.size() + waiting.size()));
                case "WRONG": throw new SQLException("there is no WRONG", "42601");
                case "DEADLOCK": waiting.clear(); if (phase == Phase.OPEN) phase = Phase.IDLE; throw new SQLException("Deadlock detected. The current transaction was rolled back", "40001", 40001);
                case "COUNT": return new Answer(List.of(new Column("n", Types.INTEGER)), null, -1);
                case "CHECKPOINT SYNC": note(sql); return changed(0);
                case "ENDLESS": return endless();
                case "WAIT", "WAIT IN VAIN":
                    try { cancelled.await(); } catch (InterruptedException ignored) { }
                    if (is("HSQL Database Engine")) dead = true;
                    if (sql.equals("WAIT IN VAIN")) return changed(0);
                    throw new SQLException("statement execution aborted", "57014");
                case "BREAK": dead = true; throw new SQLException("The connection attempt broke", "08006");
                case "REFUSED": throw new SQLException("The link of a database cannot be made", "08001");
                case "SELECT txid_current()": return one("id", Types.BIGINT, String.valueOf(phase == Phase.IDLE ? NUMBER.incrementAndGet() : transaction));
                case "SHOW default_transaction_read_only": return one("setting", Types.VARCHAR, setting ? "on" : "off");
                case "SELECT @@session.tx_read_only", "PRAGMA query_only": return one("setting", Types.INTEGER, setting ? "1" : "0");
                case "SET default_transaction_read_only = on", "SET SESSION TRANSACTION READ ONLY", "PRAGMA query_only = 1": setting = true; return changed(0);
                case "RESET default_transaction_read_only", "SET SESSION TRANSACTION READ WRITE", "PRAGMA query_only = 0": setting = false; return changed(0);
                case "VALUES": return values();
                case "ARRAYS": return arrays();
                case "SELECT CELLS": return new Answer(List.of(new Column("note", Types.VARCHAR), new Column("photo", Types.BLOB)), List.of(new Object[] { "한글", new byte[] { 1, 2, (byte) 0xff } }, new Object[2]), -1);
                // Its bytes are asked for nowhere.
                case "UUIDS": return new Answer(List.of(new Column("id", Types.BINARY, "UUID")), List.of(new Object[] { new Shown("0193f8a2-7c11-7d30-9a4b-2f6e5d1c0b9a", null) }, new Object[1]), -1);
                default:
                    // The question about a query around it.
                    if (is("Firebird") && sql.equals("SELECT x.C1, IIF(x.C2 IS NULL, NULL, 1), x.C3 FROM (ARRAYS\n) x (C1, C2, C3)"))
                        return new Answer(List.of(new Column("C1", Types.INTEGER), new Column("CASE", Types.INTEGER), new Column("C3", Types.VARCHAR)),
                            List.of(new Object[] { "1", null, "none" }, new Object[] { "2", "1", "some" }), -1);
                    throw new SQLException("unknown statement " + text, "42601");
            }
        }

        /** Days and moments as the driver of DuckDB gives them: the last number of a type stands for infinity, and only the objects know the era. */
        Answer endless() {
            var first = new java.util.ArrayList<Object>();
            for (int sign : new int[] { 1, -1 }) {
                var micros = java.time.LocalDateTime.ofEpochSecond(Math.floorDiv(sign * Long.MAX_VALUE, 1000000L), (int) Math.floorMod(sign * Long.MAX_VALUE, 1000000L) * 1000, java.time.ZoneOffset.UTC);
                first.add(new Shown("a day", java.time.LocalDate.ofEpochDay(sign * (long) Integer.MAX_VALUE))); first.add(new Shown("a moment", micros)); first.add(new Shown("a moment", micros.atOffset(java.time.ZoneOffset.UTC)));
            }
            first.add(new Shown("0044-03-15", java.time.LocalDate.of(-43, 3, 15))); first.add(new Shown("0044-03-15 12:00:00.0", java.time.LocalDateTime.of(-43, 3, 15, 12, 0)));
            first.add(new Refused(new java.time.DateTimeException("Instant exceeds minimum or maximum instant")));
            var columns = new ArrayList<Column>();
            for (String type : "DATE TIMESTAMP TIMESTAMP_TZ DATE TIMESTAMP TIMESTAMP_TZ DATE TIMESTAMP TIMESTAMP_S".split(" "))
                columns.add(new Column("c" + columns.size(), type.equals("DATE") ? Types.DATE : type.endsWith("TZ") ? Types.TIMESTAMP_WITH_TIMEZONE : Types.TIMESTAMP, type.replace("_TZ", " WITH TIME ZONE")));
            return new Answer(columns, List.<Object[]>of(first.toArray()), -1);
        }

        Answer arrays() {
            return new Answer(List.of(new Column("ID", Types.INTEGER), new Column("CELLS", Types.ARRAY), new Column("NOTE", Types.VARCHAR)), List.of(), -1);
        }

        Answer values() {
            byte[] some = { 1, 2, (byte) 0xff }, large = new byte[300 * 1024];
            var zone = java.time.OffsetDateTime.parse("2026-12-23T12:34:56.789+09:00");
            List<Column> columns = List.of(new Column("some", Types.BLOB), new Column("large", Types.BLOB), new Column("long", Types.VARCHAR), new Column("small", Types.DECIMAL),
                new Column("round", Types.NUMERIC), new Column("huge", Types.DECIMAL), new Column("clock", Types.TIME), new Column("zoned clock", Types.TIME_WITH_TIMEZONE),
                new Column("zoned", Types.TIMESTAMP_WITH_TIMEZONE), new Column("day", Types.TIMESTAMP), new Column("far", Types.TIMESTAMP_WITH_TIMEZONE), new Column("list", Types.ARRAY),
                new Column("odd", Types.OTHER));
            Object list = proxy((self, method, args) -> method.getName().equals("getArray") ? new Object[] { 1, null, new int[] { 2, 3 }, some } : nothing(method.getReturnType()), java.sql.Array.class);
            Object[] row = { some, large, "x".repeat(600000), new Shown("1E-10", null), new Shown("1.5E+3", null), new Shown("1E+999999999", null), java.time.LocalTime.of(12, 0),
                java.time.OffsetTime.parse("12:00Z"), zone, new Shown("2026-12-23 00:00:00.0", java.time.LocalDateTime.of(2026, 12, 23, 0, 0)), java.time.OffsetDateTime.parse("+10000-01-01T00:00Z"),
                list, new Refused(new SQLFeatureNotSupportedException("no such type", "0A000")) };
            return new Answer(columns, List.of(row, new Object[columns.size()]), -1);
        }
    }

    /** A value whose text is not what its object says. */
    private record Shown(String text, Object object) { }

    private static ResultSetMetaData about(Answer answer) {
        return proxy((self, method, args) -> switch (method.getName()) {
            case "getColumnCount" -> answer.columns().size();
            case "getColumnLabel", "getColumnName" -> answer.columns().get((int) args[0] - 1).name();
            case "getColumnType" -> answer.columns().get((int) args[0] - 1).type();
            case "getColumnTypeName" -> answer.columns().get((int) args[0] - 1).typeName();
            default -> nothing(method.getReturnType());
        }, ResultSetMetaData.class);
    }

    private static ResultSet result(Line line, Answer answer) {
        int[] at = { -1 };
        // COUNT has no end, and nothing stops the driver from giving what it has.
        if (answer.rows() == null) return proxy((self, method, args) -> switch (method.getName()) {
            case "next" -> { Thread.sleep(5); yield ++at[0] < 5000; }
            case "getMetaData" -> about(answer);
            case "getString", "getObject" -> String.valueOf(at[0]);
            default -> nothing(method.getReturnType());
        }, ResultSet.class);
        return proxy((self, method, args) -> {
            Object value = args != null && args.length > 0 && args[0] instanceof Integer column && at[0] >= 0 && at[0] < answer.rows().size() ? answer.rows().get(at[0])[column - 1] : null;
            return switch (method.getName()) {
                case "next" -> ++at[0] < answer.rows().size();
                case "getMetaData" -> about(answer);
                case "getString" -> {
                    if (value instanceof Refused refused) throw refused.error();
                    if (value instanceof java.sql.Array) throw new SQLFeatureNotSupportedException("no text of an array");
                    yield value instanceof Shown shown ? shown.text() : value == null ? null : value.toString();
                }
                case "getObject" -> { if (value instanceof Refused refused) throw refused.error(); yield value instanceof Shown shown ? shown.object() : value; }
                // The driver of DuckDB has no streams, that of Derby would give nothing else for a large value.
                case "getBinaryStream" -> { if (line.is("DuckDB")) throw new SQLFeatureNotSupportedException("getBinaryStream"); yield value == null ? null : new ByteArrayInputStream((byte[]) value); }
                case "getCharacterStream" -> { if (line.is("DuckDB")) throw new SQLFeatureNotSupportedException("getCharacterStream"); yield value == null ? null : new StringReader(value.toString()); }
                case "getBytes" -> { if (!line.is("DuckDB")) throw new SQLFeatureNotSupportedException("getBytes"); yield value; }
                case "getBlob" -> {
                    if (line.is("DuckDB")) throw new SQLFeatureNotSupportedException("getBlob");
                    yield value == null ? null : proxy((blob, asked, given) -> asked.getName().equals("length") ? (long) ((byte[]) value).length : nothing(asked.getReturnType()), java.sql.Blob.class);
                }
                default -> nothing(method.getReturnType());
            };
        }, ResultSet.class);
    }

    private static Statement statement(Line line, String prepared) {
        Answer[] last = { null };
        return proxy((self, method, args) -> switch (method.getName()) {
            case "execute" -> { last[0] = line.run((String) args[0]); yield last[0].columns() != null; }
            case "executeQuery" -> {
                String sql = args == null ? prepared : (String) args[0];
                last[0] = line.run(sql);
                if (line.is("Firebird") && sql.equals("ARRAYS")) throw new SQLFeatureNotSupportedException("Types.ARRAY is not supported", "0A000");
                yield result(line, last[0]);
            }
            case "getResultSet" -> {
                if (line.is("Firebird") && last[0].columns().stream().anyMatch(column -> column.type() == Types.ARRAY)) throw new SQLFeatureNotSupportedException("Types.ARRAY is not supported", "0A000");
                yield result(line, last[0]);
            }
            case "getMetaData" -> about(line.answer(prepared, prepared));
            case "getMoreResults" -> { last[0] = changed(-1); yield false; }
            case "getUpdateCount" -> last[0].count();
            case "getLargeUpdateCount" -> (long) last[0].count();
            case "cancel" -> { line.cancelled.countDown(); yield null; }
            default -> nothing(method.getReturnType());
        }, PreparedStatement.class);
    }

    @Override public Connection connect(String url, Properties properties) {
        if (!acceptsURL(url)) return null;
        var line = new Line(url.substring("jdbc:fixture:".length()));
        DatabaseMetaData about = proxy((self, method, args) -> switch (method.getName()) {
            case "getURL" -> url;
            case "getDatabaseProductName" -> line.product;
            case "getDatabaseProductVersion", "getDriverVersion" -> "1.0";
            case "getDriverName" -> "Fixture";
            case "supportsTransactions" -> true;
            default -> nothing(method.getReturnType());
        }, DatabaseMetaData.class);
        List<Class<?>> types = new ArrayList<>(List.of(Connection.class));
        if (line.is("PostgreSQL")) types.add(Told.class);
        if (line.is("MySQL")) types.add(Talking.class);
        return proxy((self, method, args) -> switch (method.getName()) {
            case "createStatement" -> { if (line.slow) Thread.sleep(400); line.cancelled = new CountDownLatch(1); yield statement(line, null); }
            case "prepareStatement" -> statement(line, (String) args[0]);
            case "getMetaData" -> about;
            case "getAutoCommit" -> line.auto;
            case "setAutoCommit" -> { line.autocommit((boolean) args[0]); yield null; }
            case "commit" -> { if (!line.auto) line.finish(true); yield null; }
            case "rollback" -> { if (!line.auto) line.finish(false); yield null; }
            case "isClosed" -> line.closed;
            case "isValid" -> {
                if (line.is("DuckDB") && line.phase == Phase.FAILED) throw new SQLException("Current transaction is aborted");
                if (!line.dead) line.use();
                yield !line.dead;
            }
            case "close" -> { line.closed = true; line.phase = Phase.IDLE; line.note("close"); if (line.log != null) Runtime.getRuntime().addShutdownHook(new Thread(() -> line.note("end"))); yield null; }
            case "setReadOnly" -> {
                if (line.is("DuckDB") || line.is("SQLite")) throw new SQLException("The read-only flag cannot be changed");
                if (line.phase != Phase.IDLE) throw new SQLException("Cannot change the transaction read-only property in the middle of a transaction.", "25001");
                line.readOnly = (boolean) args[0];
                yield null;
            }
            // Many drivers only repeat what they were told.
            case "isReadOnly" -> line.readOnly && !line.is("H2");
            case "getTransactionIsolation" -> { line.use(); yield Connection.TRANSACTION_READ_COMMITTED; }
            case "getCatalog" -> "shop";
            case "getSchema" -> { line.use(); yield line.schema; }
            case "setSchema" -> { line.use(); if (args[0].equals("gone")) throw new SQLException("There is no schema gone", "3F000"); line.schema = (String) args[0]; yield null; }
            case "getTransactionState" -> line.phase;
            case "getSession" -> (Session) () -> () -> line.phase != Phase.IDLE;
            case "equals" -> self == args[0];
            case "hashCode" -> System.identityHashCode(self);
            default -> nothing(method.getReturnType());
        }, types.toArray(Class<?>[]::new));
    }

    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:fixture:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 1; }
    @Override public int getMinorVersion() { return 0; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
