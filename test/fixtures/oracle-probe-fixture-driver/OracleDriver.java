package oracle.jdbc;

import java.sql.Connection;
import java.sql.Driver;
import java.sql.DriverPropertyInfo;
import java.sql.SQLException;
import java.util.Properties;
import java.util.logging.Logger;

public final class OracleDriver implements Driver {
    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!url.equals("jdbc:oracle:thin:@//127.0.0.1:15210/freepdb1") || !"APP".equals(properties.getProperty("user"))) {
            throw new SQLException("Unexpected fixture profile", "08000", 12154);
        }
        // The wrapper should keep the test password out of the IPC error.
        throw new SQLException("Fixture authentication failure for " + properties.getProperty("password"), "28000", 1017);
    }
    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:oracle:thin:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 0; }
    @Override public int getMinorVersion() { return 1; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
