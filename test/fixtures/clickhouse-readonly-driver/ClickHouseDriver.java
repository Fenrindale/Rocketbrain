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
import java.util.ArrayList;
import java.util.Arrays;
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

    private static ResultSet tables(String[] requestedTypes) {
        String[][] all = {
            { "events", "TABLE" },
            { "events_view", "VIEW" },
            { "events_mv", "MATERIALIZED VIEW" },
            { "cache", "MEMORY TABLE" },
            { "events_log", "LOG TABLE" },
            { "events_remote", "REMOTE TABLE" },
            { "labels", "DICTIONARY" },
            { "system_events", "SYSTEM TABLE" },
            { "tmp_events", "TEMPORARY TABLE" }
        };
        var selected = new ArrayList<String[]>();
        for (String[] row : all) {
            if (requestedTypes == null || Arrays.asList(requestedTypes).contains(row[1])) selected.add(row);
        }
        final int[] position = { -1 };
        return proxy(ResultSet.class, (self, method, args) -> switch (method.getName()) {
            case "next" -> ++position[0] < selected.size();
            case "getString" -> switch (String.valueOf(args[0])) {
                case "TABLE_CAT" -> "";
                case "TABLE_SCHEM" -> "fixture";
                case "TABLE_NAME" -> selected.get(position[0])[0];
                case "TABLE_TYPE" -> selected.get(position[0])[1];
                default -> null;
            };
            default -> primitive(method.getReturnType());
        });
    }

    private static ResultSet result(String column, String value) {
        final int[] position = { 0 };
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

    private static ResultSet projectionResult(boolean definition) {
        String[] labels = definition ? new String[] { "database", "table", "name", "query" } :
            new String[] { "database", "table", "name", "type" };
        String[] values = definition ? new String[] { "fixture", "events", "by_day", "SELECT id ORDER BY day" } :
            new String[] { "fixture", "events", "by_day", "Normal" };
        final int[] position = { 0 };
        ResultSetMetaData columns = proxy(ResultSetMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getColumnCount" -> labels.length;
            case "getColumnLabel" -> labels[(int) args[0] - 1];
            case "getColumnType" -> Types.VARCHAR;
            case "getColumnTypeName" -> "String";
            case "isNullable" -> ResultSetMetaData.columnNoNulls;
            case "getPrecision", "getScale" -> 0;
            default -> primitive(method.getReturnType());
        });
        return proxy(ResultSet.class, (self, method, args) -> switch (method.getName()) {
            case "getMetaData" -> columns;
            case "next" -> ++position[0] == 1;
            case "getString" -> values[(int) args[0] - 1];
            case "getCharacterStream" -> new StringReader(values[(int) args[0] - 1]);
            default -> primitive(method.getReturnType());
        });
    }

    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!acceptsURL(url)) return null;
        boolean named = "reader".equals(properties.getProperty("user")) &&
            "ephemeral".equals(properties.getProperty("password"));
        boolean anonymous = !properties.containsKey("user") && !properties.containsKey("password");
        if (!named && !anonymous) throw new SQLException("Unexpected JDBC authentication properties", "RB006");
        DatabaseMetaData metadata = proxy(DatabaseMetaData.class, (self, method, args) -> switch (method.getName()) {
            case "getDatabaseProductName" -> "ClickHouse";
            case "getDatabaseProductVersion" -> "25.1.1";
            case "getDriverName" -> "ClickHouse JDBC fixture";
            case "getDriverVersion" -> "v2";
            case "getTables" -> tables((String[]) args[3]);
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
                } else if (sql.equals("SELECT database, table, name, type FROM system.projections " +
                        "WHERE database = 'fixture' AND table = 'events' ORDER BY name LIMIT 65")) {
                    yield proxy(PreparedStatement.class, (self2, method2, args2) ->
                        method2.getName().equals("executeQuery") ? projectionResult(false) :
                            primitive(method2.getReturnType()));
                } else if (sql.equals("SELECT database, table, name, query FROM system.projections " +
                        "WHERE database = 'fixture' AND table = 'events' ORDER BY name LIMIT 65")) {
                    yield proxy(PreparedStatement.class, (self2, method2, args2) ->
                        method2.getName().equals("executeQuery") ? projectionResult(true) :
                            primitive(method2.getReturnType()));
                } else throw new SQLException("Fixture query outside observed table", "42000");
                yield proxy(PreparedStatement.class, (self2, method2, args2) ->
                    method2.getName().equals("executeQuery") ? result(column, value) :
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
