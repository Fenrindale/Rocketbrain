package lab.sql;

import java.net.UnknownHostException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.DriverPropertyInfo;
import java.sql.SQLException;
import java.util.Locale;
import java.util.Properties;
import java.util.logging.Logger;

/** Test-only driver: it never connects. The end of the URL says how it fails, and every attempt leaves a library and a log behind. */
public final class FailingDriver implements Driver {
    @Override public Connection connect(String url, Properties properties) throws SQLException {
        if (!acceptsURL(url)) return null;
        try {
            Files.write(Files.createTempFile("libfailing", ".so"), new byte[4096]);
            Files.createDirectories(Path.of("log"));
            Files.writeString(Path.of("log", "failing.log"), "started");
        } catch (java.io.IOException error) { throw new SQLException("The driver could not write its files.", "58030", error); }
        switch (url.substring("jdbc:lab:".length())) {
            case "cause" -> throw new SQLException("The attempt failed.", "08001", 7, new UnknownHostException("db.example.test"));
            case "stateless" -> throw new SQLException("IO Error: the file is locked");
            case "echo" -> throw new SQLException("Refused " + properties, "28000", 1045);
            case "unloaded" -> throw new NoClassDefFoundError("org/example/Missing");
            case "language" -> throw new SQLException("Language " + Locale.getDefault().getLanguage(), "42000");
            case "chain" -> {
                var first = new SQLException("The database did not start.", "XJ040", 40000);
                first.setNextException(new SQLException("Another process holds it.", "XSDB6", 45000));
                throw first;
            }
            default -> throw new SQLException("", "HY000");
        }
    }
    @Override public boolean acceptsURL(String url) { return url.startsWith("jdbc:lab:"); }
    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties properties) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 1; }
    @Override public int getMinorVersion() { return 0; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() { return Logger.getGlobal(); }
}
