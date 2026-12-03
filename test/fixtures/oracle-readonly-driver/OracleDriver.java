package oracle.jdbc;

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
import java.sql.Statement;
import java.sql.Types;
import java.util.Properties;
import java.util.logging.Logger;

/** Test-only driver: verifies transaction setup before a query, not Oracle compatibility. */
public final class OracleDriver implements Driver {
    private static <T> T proxy(Class<T> type, InvocationHandler handler) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] { type }, handler));
    }

    private static Object primitive(Class<?> type) {
        if (type == boolean.class) return false;
        if (type == int.class) return 0;
        if (type == long.class) return 0L;
        if (type == short.class) return (short) 0;
        return null;
    }

    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!acceptsURL(url) || !"reader".equals(properties.getProperty("user"))) return null;
        final boolean[] transaction = { false };
        final boolean rejectTransaction = url.endsWith(":FAIL");
        DatabaseMetaData metadata = proxy(DatabaseMetaData.class, (self, method, args) ->
            method.getName().equals("getDatabaseProductName") ? "Oracle Database" : primitive(method.getReturnType()));
        ResultSetMetaData columns = proxy(ResultSetMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getColumnCount" -> 1;
            case "getColumnLabel" -> "ID";
            case "getColumnType" -> Types.INTEGER;
            case "getColumnTypeName" -> "NUMBER";
            case "isNullable" -> ResultSetMetaData.columnNoNulls;
            case "getPrecision" -> 9;
            case "getScale" -> 0;
            default -> primitive(method.getReturnType());
        });
        final int[] row = { 0 };
        ResultSet result = proxy(ResultSet.class, (self, method, args) -> switch (method.getName()) {
            case "getMetaData" -> columns;
            case "next" -> ++row[0] == 1;
            case "getString" -> "7";
            default -> primitive(method.getReturnType());
        });
        Statement transactionStatement = proxy(Statement.class, (self, method, args) -> {
            if (method.getName().equals("execute")) {
                if (!"SET TRANSACTION READ ONLY".equals(args[0]) || rejectTransaction)
                    throw new SQLException("Read-only transaction rejected", "42000");
                transaction[0] = true;
                return true;
            }
            return primitive(method.getReturnType());
        });
        PreparedStatement query = proxy(PreparedStatement.class, (self, method, args) -> {
            if (method.getName().equals("executeQuery")) {
                if (!transaction[0]) throw new SQLException("Query started before read-only transaction", "42000");
                return result;
            }
            return primitive(method.getReturnType());
        });
        return proxy(Connection.class, (self, method, args) -> switch (method.getName()) {
            case "getMetaData" -> metadata;
            case "setAutoCommit" -> {
                if (!Boolean.FALSE.equals(args[0])) throw new SQLException("Autocommit must be disabled", "42000");
                yield null;
            }
            case "setReadOnly" -> throw new SQLException("JDBC hint is not an Oracle safety boundary", "42000");
            case "createStatement" -> transactionStatement;
            case "prepareStatement" -> {
                if (!"SELECT ID FROM HR.PEOPLE".equals(args[0]) &&
                    !"SELECT * FROM HR.PEOPLE".equals(args[0]))
                    throw new SQLException("Unexpected SQL", "42000");
                yield query;
            }
            default -> primitive(method.getReturnType());
        });
    }

    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:oracle:thin:@mock:1521:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 0; }
    @Override public int getMinorVersion() { return 1; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
