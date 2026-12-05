import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;

// Seeds an owned temporary database, then exits so Embedded may lock it.
class DerbyFixture {
    public static void main(String[] args) throws Exception {
        Class.forName("org.apache.derby.jdbc.EmbeddedDriver");
        try (Connection connection = DriverManager.getConnection("jdbc:derby:" + args[0] + ";create=true")) {
            try (Statement statement = connection.createStatement()) {
                statement.executeUpdate("CREATE TABLE APP.SAMPLE(ID INT PRIMARY KEY, LABEL VARCHAR(30))");
                statement.executeUpdate("INSERT INTO APP.SAMPLE VALUES (1, 'alpha'), (2, 'beta')");
            }
        }
    }
}
