package fixture;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.Driver;
import java.sql.DriverPropertyInfo;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.logging.Logger;

/**
 * Test-only driver of a database that does not stop a statement when it is asked to. The product in its URL, jdbc:stubborn:<product>, says what does:
 * "Apache Derby" closes a connection whose thread is interrupted, any other goes on until SELECT release is run at another connection, and an UPDATE
 * outside a transaction is even kept after its connection was ended. All connections share the kept rows.
 */
public final class StubbornDriver implements Driver {
    private static final List<String> KEPT = new CopyOnWriteArrayList<>();
    private static volatile CountDownLatch released = new CountDownLatch(1), connects = new CountDownLatch(0);
    private static volatile int open;

    private static <T> T proxy(Class<T> type, InvocationHandler handler) {
        return type.cast(Proxy.newProxyInstance(StubbornDriver.class.getClassLoader(), new Class<?>[] { type }, handler));
    }

    private static Object nothing(Class<?> type) {
        if (type == boolean.class) return false;
        if (type == int.class) return 0;
        return type == long.class ? (Object) 0L : null;
    }

    private static final class Line {
        final String product;
        final List<String> waiting = new ArrayList<>();
        volatile boolean auto = true, closed;

        Line(String product) { this.product = product; }

        void await() throws SQLException {
            for (;;) {
                try { released.await(); return; }
                catch (InterruptedException interrupted) {
                    if (!product.equals("Apache Derby")) continue;
                    closed = true;
                    waiting.clear();
                    Thread.currentThread().interrupt();
                    throw new SQLException("The connection was closed by an interrupt.", "08000");
                }
            }
        }

        /** The one value of a query, or null for a change. */
        String run(String sql) throws SQLException {
            if (closed) throw new SQLException("The connection is closed.", "08003");
            if (sql.startsWith("INSERT ")) { (auto ? KEPT : waiting).add(sql.substring(7)); return null; }
            switch (sql) {
                case "SELECT rows": { var all = new ArrayList<>(KEPT); all.addAll(waiting); return String.join(",", all); }
                case "SELECT wait": await(); if (closed) throw new SQLException("The connection is closed.", "08003"); return "waited";
                case "UPDATE wait": { boolean isOwn = auto; await(); if (isOwn) KEPT.add("late"); else if (!closed) waiting.add("late"); return null; }
                case "UPDATE wait; COMMIT": await(); KEPT.add("late"); return null;
                case "SELECT release": released.countDown(); connects.countDown(); return "released";
                case "SELECT hold": connects = new CountDownLatch(1); return "held";
                case "SELECT connections": return String.valueOf(open);
                case "SELECT language": return System.getProperty("user.language");
                case "SELECT library":
                    try { return Files.writeString(Files.createDirectories(Path.of("unpacked")).resolve("native.bin"), "left behind").getFileName().toString(); }
                    catch (java.io.IOException error) { throw new SQLException(error); }
                default: throw new SQLException("unknown statement " + sql, "42601");
            }
        }
    }

    private static ResultSet result(String value) {
        int[] at = { 0 };
        ResultSetMetaData about = proxy(ResultSetMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getColumnCount" -> 1;
            case "getColumnLabel", "getColumnName" -> "value";
            case "getColumnType" -> Types.VARCHAR;
            case "getColumnTypeName" -> "VARCHAR";
            default -> nothing(method.getReturnType());
        });
        return proxy(ResultSet.class, (self, method, args) -> switch (method.getName()) {
            case "next" -> at[0]++ == 0;
            case "getMetaData" -> about;
            case "getString", "getObject" -> value;
            default -> nothing(method.getReturnType());
        });
    }

    private static PreparedStatement statement(Line line, String prepared) {
        String[] value = { null };
        return proxy(PreparedStatement.class, (self, method, args) -> switch (method.getName()) {
            case "execute" -> { value[0] = line.run(args == null ? prepared : (String) args[0]); yield value[0] != null; }
            case "executeQuery" -> { value[0] = line.run(args == null ? prepared : (String) args[0]); yield result(value[0]); }
            case "getResultSet" -> value[0] == null ? null : result(value[0]);
            case "getMoreResults" -> { value[0] = null; yield false; }
            case "getUpdateCount" -> -1;
            case "getLargeUpdateCount" -> -1L;
            case "cancel" -> throw new SQLFeatureNotSupportedException("no cancel", "0A000");
            default -> nothing(method.getReturnType());
        });
    }

    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!acceptsURL(url)) return null;
        try { connects.await(); } catch (InterruptedException error) { throw new SQLException(error); }
        var line = new Line(url.substring("jdbc:stubborn:".length()));
        synchronized (KEPT) { open++; }
        DatabaseMetaData about = proxy(DatabaseMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getDatabaseProductName" -> line.product;
            case "getDatabaseProductVersion", "getDriverVersion" -> "1.0";
            case "getDriverName" -> "Stubborn";
            case "supportsTransactions" -> true;
            default -> nothing(method.getReturnType());
        });
        boolean[] left = { false };
        return proxy(Connection.class, (self, method, args) -> switch (method.getName()) {
            case "createStatement" -> statement(line, null);
            case "prepareStatement" -> statement(line, (String) args[0]);
            case "getMetaData" -> about;
            case "getAutoCommit" -> line.auto;
            case "setAutoCommit" -> { line.auto = (boolean) args[0]; yield null; }
            case "commit" -> { KEPT.addAll(line.waiting); line.waiting.clear(); yield null; }
            case "rollback" -> { line.waiting.clear(); yield null; }
            case "isClosed" -> line.closed;
            case "isValid" -> !line.closed;
            case "abort", "close" -> {
                line.closed = true;
                if (method.getName().equals("close")) synchronized (KEPT) { if (!left[0]) { left[0] = true; open--; } }
                yield null;
            }
            case "getTransactionIsolation" -> Connection.TRANSACTION_READ_COMMITTED;
            case "getSchema" -> "main";
            case "equals" -> self == args[0];
            case "hashCode" -> System.identityHashCode(self);
            default -> nothing(method.getReturnType());
        });
    }

    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:stubborn:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 1; }
    @Override public int getMinorVersion() { return 0; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
