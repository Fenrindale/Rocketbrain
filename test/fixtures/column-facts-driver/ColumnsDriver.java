package fixture;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.Driver;
import java.sql.DriverPropertyInfo;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.logging.Logger;

/**
 * Test-only driver with one table. It gives the default of a column as a stream, as the driver of Oracle does: whoever reads a later column first finds
 * the stream closed. The default of the last column fails always, and of that one the driver says nothing else either.
 */
public final class ColumnsDriver implements Driver {
    private static final List<String> ORDER = List.of("TABLE_CAT", "TABLE_SCHEM", "TABLE_NAME", "COLUMN_NAME", "DATA_TYPE", "TYPE_NAME", "COLUMN_SIZE", "DECIMAL_DIGITS",
        "COLUMN_DEF", "IS_NULLABLE", "IS_AUTOINCREMENT", "IS_GENERATEDCOLUMN");
    private static final String BROKEN = "broken";
    private static final String[][] COLUMNS = {
        { null, "shop", "crate", "id", "4", "INTEGER", "10", "0", "next(crate)", "NO", "NO", "NO" },
        { null, "shop", "crate", "label", "12", "VARCHAR", "40", null, null, "NO", "NO", "NO" },
        { null, "shop", "crate", "weight", "4", "INTEGER", "10", "0", "1", "NO", "NO", "NO" },
        { null, "shop", "crate", "seal", "4", "INTEGER", "10", "0", BROKEN, "NO", "", "" }
    };

    private static Object plain(Class<?> type) {
        return type == boolean.class ? (Object) false : type == int.class ? (Object) 0 : type == long.class ? (Object) 0L : null;
    }
    private static <T> T of(Class<T> type, InvocationHandler handler) {
        return type.cast(Proxy.newProxyInstance(ColumnsDriver.class.getClassLoader(), new Class<?>[] { type }, handler));
    }
    private static ResultSet rows(String[][] rows) {
        int[] at = { -1, -1 };
        return of(ResultSet.class, (proxy, method, given) -> switch (method.getName()) {
            case "next" -> { at[1] = -1; yield ++at[0] < rows.length; }
            case "getString" -> {
                int column = ORDER.indexOf((String) given[0]);
                if (column < 0) throw new SQLException("There is no such column.");
                String value = rows[at[0]][column];
                if (given[0].equals("COLUMN_DEF") && (at[1] > column || BROKEN.equals(value))) throw new SQLException("Stream has already been closed");
                at[1] = Math.max(at[1], column);
                yield value;
            }
            default -> plain(method.getReturnType());
        });
    }
    private static final Map<String, String> ABOUT = Map.of("getDatabaseProductName", "Fixture", "getDatabaseProductVersion", "1", "getDriverName", "Fixture", "getDriverVersion", "1",
        "getIdentifierQuoteString", "\"");
    // The keys of one table, and of all where no table is named, as the driver of PostgreSQL gives them.
    private static final String[][] KEYS = { { null, "shop", "crate", "id" }, { null, "shop", "pair", "one" }, { null, "shop", "pair", "two" } };
    private static String[][] keys(Object table) { return java.util.Arrays.stream(KEYS).filter(key -> table == null || key[2].equals(table)).toArray(String[][]::new); }
    private static final DatabaseMetaData METADATA = of(DatabaseMetaData.class, (proxy, method, given) ->
        method.getName().equals("getColumns") ? rows(COLUMNS) : method.getName().equals("getPrimaryKeys") ? rows(keys(given[2])) : method.getReturnType() == ResultSet.class ? rows(new String[0][]) : ABOUT.getOrDefault(method.getName(), null) instanceof String text ? text : plain(method.getReturnType()));

    @Override public Connection connect(String url, Properties properties) {
        if (!acceptsURL(url)) return null;
        boolean[] auto = { true };
        return of(Connection.class, (proxy, method, given) -> switch (method.getName()) {
            case "getMetaData" -> METADATA;
            case "getAutoCommit" -> auto[0];
            case "setAutoCommit" -> { auto[0] = (boolean) given[0]; yield null; }
            case "getSchema" -> "shop";
            case "isValid" -> true;
            default -> plain(method.getReturnType());
        });
    }
    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:columns:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 1; }
    @Override public int getMinorVersion() { return 0; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
