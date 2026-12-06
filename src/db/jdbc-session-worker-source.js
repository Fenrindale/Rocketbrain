'use strict';

// Reuse the vetted JDBC class loader, wire format, metadata reader and SELECT
// executor. Only the process lifetime differs from the one-shot worker.
const oneShot = require('./jdbc-worker-source.json');
const marker = '    public static void main(String[] args) {';
const boundary = oneShot.indexOf(marker);
if (boundary < 0) throw Error('The JDBC worker entry point changed.');

module.exports = oneShot.slice(0, boundary) + String.raw`
    public static void main(String[] args) {
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        try (var ignored = new PrintStream(OutputStream.nullOutputStream())) {
            System.setOut(ignored);
            System.setErr(ignored);
            if (!"RBJDBCSESSION1".equals(in.readLine())) throw new Exception("Protocol mismatch");
            String sha = input(in), className = input(in), url = input(in), user = input(in), password = input(in);
            String noAuth = input(in);
            if (!"0".equals(noAuth) && !"1".equals(noAuth)) throw new Exception("Authentication mode invalid");
            int count = Integer.parseInt(input(in));
            if (count < 0 || count > 6) throw new Exception("Dependency count invalid");
            List<String> hashes = new ArrayList<>();
            for (int i = 0; i < count; i++) hashes.add(input(in));
            Path jar = Path.of("driver.jar").toAbsolutePath();
            verifyJar(jar, sha);
            List<Path> artifacts = new ArrayList<>();
            artifacts.add(jar);
            for (int i = 0; i < count; i++) {
                Path library = Path.of("library-" + i + ".jar").toAbsolutePath();
                verifyJar(library, hashes.get(i));
                artifacts.add(library);
            }
            try (var loader = new DriverLoader(artifacts)) {
                if (!loader.declaresDriver(className)) throw new SQLException("Driver class is not in primary JAR", "RB004");
                Thread.currentThread().setContextClassLoader(loader);
                Class<? extends Driver> type = Class.forName(className, false, loader).asSubclass(Driver.class);
                if (type.getClassLoader() != loader) throw new SQLException("Driver class ownership", "RB004");
                Driver driver = type.getConstructor().newInstance();
                var properties = new Properties();
                if ("0".equals(noAuth)) {
                    properties.setProperty("user", user);
                    properties.setProperty("password", password);
                }
                try (Connection connection = driver.connect(url, properties)) {
                    if (connection == null) throw new SQLException("Driver rejected this URL", "08001");
                    DatabaseMetaData metadata = connection.getMetaData();
                    readOnly(connection, metadata);
                    try { catalog(connection, metadata); }
                    finally { rollbackReadOnly(connection, metadata); }
                    while (true) {
                        String operation = in.readLine();
                        if (operation == null) break;
                        if ("close".equals(operation)) break;
                        try {
                            if ("catalog".equals(operation)) catalog(connection, metadata);
                            else if ("describe".equals(operation))
                                describe(metadata, input(in), input(in), input(in));
                            else if ("query".equals(operation)) {
                                String sql = input(in);
                                int maxRows = Integer.parseInt(input(in));
                                if (maxRows < 1 || maxRows > 500) throw new SQLException("Invalid row limit", "RB001");
                                query(connection, metadata, sql, maxRows);
                            } else throw new SQLException("Protocol operation invalid", "RB001");
                        } catch (SQLException error) {
                            String state = error.getSQLState();
                            emit("E", state != null && state.matches("[A-Z0-9]{5}") ? state : "JDBC0");
                        } catch (Exception | LinkageError error) {
                            emit("E", "JDBC0");
                        } finally {
                            try { rollbackReadOnly(connection, metadata); }
                            catch (SQLException error) { break; }
                        }
                    }
                    rollbackReadOnly(connection, metadata);
                }
            }
        } catch (SQLException error) {
            String state = error.getSQLState();
            try { emit("E", state != null && state.matches("[A-Z0-9]{5}") ? state : "JDBC0"); }
            catch (Exception ignored) { }
        } catch (Exception | LinkageError error) {
            try { emit("E", "JDBC0"); }
            catch (Exception ignored) { }
        }
    }
}
`;
