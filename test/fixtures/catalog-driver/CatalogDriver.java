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
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.logging.Logger;

/**
 * Test-only driver whose catalog stands in a file, jdbc:catalog:<file>. A line has tabs between its parts. "says" gives a text or a yes of the metadata
 * by the name of its method. "asked" gives a row to every statement with these words in it. Any other line is a row for the method it begins with, as
 * NAME=value, and is found by the schema and the table asked for: where JDBC takes a pattern, an underscore stands for any sign.
 */
public final class CatalogDriver implements Driver {
    private static Object plain(Class<?> type) { return type == boolean.class ? (Object) false : type == int.class ? (Object) 0 : type == long.class ? (Object) 0L : null; }
    private static <T> T of(Class<T> type, InvocationHandler handler) { return type.cast(Proxy.newProxyInstance(CatalogDriver.class.getClassLoader(), new Class<?>[] { type }, handler)); }

    private static ResultSet rows(List<Map<String, String>> rows) {
        int[] at = { -1 };
        return of(ResultSet.class, (proxy, method, given) -> switch (method.getName()) {
            case "next" -> ++at[0] < rows.size();
            case "getString" -> rows.get(at[0]).get(String.valueOf(given[0]));
            case "getCharacterStream" -> new java.io.StringReader(rows.get(at[0]).get(String.valueOf(given[0])));
            case "getInt" -> Integer.parseInt(rows.get(at[0]).get(String.valueOf(given[0])));
            case "getBoolean" -> "true".equals(rows.get(at[0]).get(String.valueOf(given[0])));
            default -> plain(method.getReturnType());
        });
    }

    private static boolean fits(String value, Object asked, boolean isPattern) {
        if (asked == null || value == null) return true;
        if (!isPattern) return asked.equals(value);
        var expression = new StringBuilder();
        String pattern = (String) asked;
        for (int at = 0; at < pattern.length(); at++) {
            char c = pattern.charAt(at);
            if (c == '\\' && at + 1 < pattern.length()) c = pattern.charAt(++at);
            else if (c == '%' || c == '_') { expression.append(c == '%' ? ".*" : "."); continue; }
            expression.append(java.util.regex.Pattern.quote(String.valueOf(c)));
        }
        return value.matches(expression.toString());
    }

    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!acceptsURL(url)) return null;
        var says = new HashMap<String, String>();
        var asked = new ArrayList<String[]>();
        var told = new HashMap<String, List<Map<String, String>>>();
        try {
            for (String line : Files.readAllLines(Path.of(url.substring("jdbc:catalog:".length())))) {
                String[] parts = line.split("\t", -1);
                if (parts[0].equals("says")) says.put(parts[1], parts[2]);
                else if (parts[0].equals("asked")) asked.add(parts);
                else {
                    var row = new HashMap<String, String>();
                    for (int at = 1; at < parts.length; at++) row.put(parts[at].substring(0, parts[at].indexOf('=')), parts[at].substring(parts[at].indexOf('=') + 1));
                    told.computeIfAbsent(parts[0], name -> new ArrayList<>()).add(row);
                }
            }
        } catch (java.io.IOException error) { throw new SQLException(error); }
        Connection[] self = { null };
        DatabaseMetaData about = of(DatabaseMetaData.class, (proxy, method, given) -> {
            String name = method.getName();
            if (name.equals("getConnection")) return self[0];
            if (name.equals("getSearchStringEscape")) return "\\";
            if (method.getReturnType() == ResultSet.class) {
                if ("unsupported".equals(says.get(name))) throw new java.sql.SQLFeatureNotSupportedException();
                String kind = name.equals("getFunctions") ? "FUNCTION" : name.equals("getProcedures") ? "PROCEDURE" : "TABLE";
                boolean isPattern = name.equals("getTables") || name.equals("getColumns") || !kind.equals("TABLE");
                return rows(told.getOrDefault(name, List.of()).stream().filter(row -> given == null || given.length < 3 || fits(row.get(kind + "_SCHEM"), given[1], isPattern) && fits(row.get(kind + "_NAME"), given[2], isPattern)).toList());
            }
            String text = says.get(name);
            if (text != null && method.getReturnType() == int.class) return Integer.parseInt(text);
            return method.getReturnType() == boolean.class ? "yes".equals(text) : text != null ? text : plain(method.getReturnType());
        });
        boolean[] auto = { true };
        return self[0] = of(Connection.class, (proxy, method, given) -> switch (method.getName()) {
            case "getMetaData" -> about;
            case "getAutoCommit" -> auto[0];
            case "setAutoCommit" -> { auto[0] = (boolean) given[0]; yield null; }
            case "getSchema" -> says.get("getSchema");
            case "isValid" -> true;
            case "prepareStatement" -> {
                if (given[0].toString().contains("information_schema.sequences") && "denied".equals(says.get("sequences"))) throw new SQLException("Access denied");
                if (given[0].toString().contains("information_schema.check_constraints") && "denied".equals(says.get("checks"))) throw new SQLException("Access denied");
                var found = new ArrayList<Map<String, String>>();
                // Every part behind the words is the value of the column in that place.
                for (String[] row : asked) if (((String) given[0]).contains(row[1])) { var values = new HashMap<String, String>(); for (int at = 2; at < row.length; at++) values.put(String.valueOf(at - 1), row[at]); found.add(values); }
                yield of(PreparedStatement.class, (statement, call, more) -> call.getName().equals("executeQuery") ? rows(found) : plain(call.getReturnType()));
            }
            default -> plain(method.getReturnType());
        });
    }
    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:catalog:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 1; }
    @Override public int getMinorVersion() { return 0; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
