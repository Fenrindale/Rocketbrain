package com.clickhouse.jdbc;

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
import java.sql.Types;
import java.util.Properties;
import java.util.logging.Logger;

/** Test-only driver that rejects transactions like ClickHouse JDBC v2. */
public final class ClickHouseDriver implements Driver {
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

    private static ResultSet result(String column, String value, boolean catalog) {
        final int[] position = { 0 };
        if (catalog) return proxy(ResultSet.class, (self, method, args) -> switch (method.getName()) {
            case "next" -> ++position[0] == 1;
            case "getString" -> switch (String.valueOf(args[0])) {
                case "TABLE_CAT" -> null;
                case "TABLE_SCHEM" -> "fixture";
                case "TABLE_NAME" -> "events";
                case "TABLE_TYPE" -> "TABLE";
                default -> null;
            };
            default -> primitive(method.getReturnType());
        });
        ResultSetMetaData columns = proxy(ResultSetMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getColumnCount" -> 1;
            case "getColumnLabel" -> column;
            case "getColumnType" -> column.equals("id") ? Types.BIGINT : Types.VARCHAR;
            case "getColumnTypeName" -> column.equals("id") ? "UInt64" : "String";
            case "isNullable" -> ResultSetMetaData.columnNoNulls;
            case "getPrecision", "getScale" -> 0;
            default -> primitive(method.getReturnType());
        });
        return proxy(ResultSet.class, (self, method, args) -> switch (method.getName()) {
            case "getMetaData" -> columns;
            case "next" -> ++position[0] == 1;
            case "getString" -> value;
            case "getCharacterStream" -> new StringReader(value);
            default -> primitive(method.getReturnType());
        });
    }

    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!acceptsURL(url) || !"reader".equals(properties.getProperty("user"))) return null;
        DatabaseMetaData metadata = proxy(DatabaseMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getDatabaseProductName" -> "ClickHouse";
            case "getDatabaseProductVersion" -> "25.1.1";
            case "getDriverName" -> "ClickHouse JDBC fixture";
            case "getDriverVersion" -> "v2";
            case "getTables" -> result(null, null, true);
            default -> primitive(method.getReturnType());
        });
        return proxy(Connection.class, (self, method, args) -> switch (method.getName()) {
            case "getMetaData" -> metadata;
            case "getCatalog" -> null;
            case "getSchema" -> "fixture";
            case "setReadOnly" -> null; // ClickHouse JDBC v2 accepts but does not enforce this hint.
            case "isReadOnly" -> true;
            case "setAutoCommit" -> throw new SQLException("setAutoCommit(false) unsupported", "0A000");
            case "rollback" -> throw new SQLException("rollback() unsupported", "0A000");
            case "prepareStatement" -> {
                String sql = (String) args[0];
                String column, value;
                if (sql.equals("SELECT currentDatabase()")) {
                    column = "currentDatabase()";
                    value = "fixture";
                } else if (sql.equals("SELECT id FROM fixture.events") ||
                           sql.equals("SELECT * FROM \"fixture\".\"events\"")) {
                    column = "id";
                    value = "7";
                } else throw new SQLException("Fixture query outside observed table", "42000");
                yield proxy(PreparedStatement.class, (self2, method2, args2) ->
                    method2.getName().equals("executeQuery") ? result(column, value, false) :
                        primitive(method2.getReturnType()));
            }
            default -> primitive(method.getReturnType());
        });
    }

    @Override public boolean acceptsURL(String url) {
        return "jdbc:clickhouse://mock:8123/fixture".equals(url);
    }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) {
        return new DriverPropertyInfo[0];
    }
    @Override public int getMajorVersion() { return 0; }
    @Override public int getMinorVersion() { return 1; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
