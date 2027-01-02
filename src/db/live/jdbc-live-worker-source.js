'use strict';

// The worker of one JDBC data source. The process lives while a console of the source is open and holds a connection for each
// of them. It runs every statement its user writes, with commit, rollback and cancel. Database Explorer reads through the same
// process, since H2, HSQLDB and Derby let one process open their files. The class loader of the approved JARs and the readers
// of Database Explorer come from the one-shot worker.
const oneShot = require('../jdbc-worker-source.json');
const marker = '    public static void main(String[] args) {';
const boundary = oneShot.indexOf(marker);
if (boundary < 0) throw Error('The JDBC worker entry point changed.');

// Those readers write to the output of their own process. Here they answer the request of their thread.
const reader = '    static void emit(String tag, String... fields) throws Exception {\n';
if (!oneShot.slice(0, boundary).includes(reader)) throw Error('The JDBC worker output changed.');

module.exports = oneShot.slice(0, boundary).replace(reader, () => reader + '        if (REPORT.get() != null) { say(REPORT.get(), "=", tag, fields); return; }\n') + String.raw`
    private static final String LIVE = "RBLIVE1";
    // What a grid takes of one value, as Settings says it: characters of a text, bytes of a binary value. A cell without characters costs memory too.
    private static final int MOST = 204800, CELL = 16;
    private static final int RESULTS = 100;
    private static final Object OUT = new Object();
    private static final ThreadLocal<String> REPORT = new ThreadLocal<>();
    // A transaction as the server sees it.
    private static final String IDLE = "IDLE", OPEN = "OPEN", FAILED = "FAILED";
    private static final String BROKEN = "Nothing was committed: a statement of this transaction failed, so the database takes back all of its changes. Roll back and make them again.";
    private static final String FULL = "The rows need more memory than the database process has. Read fewer of them at once, or give it more memory in Help > Change Memory Settings.";
    private static final String ENDED = "The database closed this connection. The next statement connects again.";
    private static final String OPEN_TO_CHANGES = "This database cannot refuse changes for one connection only.";
    // What a grid shows of a value that the driver cannot read, and the type of a column of which it is only known whether there is a value.
    private static final String UNREAD = "<not readable>";
    private static final int UNSEEN = Integer.MIN_VALUE;
    // The requests of the user's own work. The others only ask or set something.
    private static final java.util.Set<String> WORK = java.util.Set.of("run", "cursor", "next", "leave", "commit", "rollback", "autocommit", "state");

    private static final class Live {
        // What the settings say for the statement that runs: the most of one value, and how many rows the driver fetches at a time (0: as it likes).
        int most = MOST, fetch;
        final Connection connection;
        final java.util.concurrent.ExecutorService worker;
        // The name of the database in lower case, and how its driver tells of the transaction, if it does.
        final String product;
        final Reading<String> told;
        volatile Statement running;
        volatile Thread stopping;
        volatile boolean stopped;
        boolean dirty, lent, lost, guarded;
        // What was read of the connection last. A transaction that failed answers no question.
        boolean refuses;
        String catalog, schema;
        int isolation;
        // The statement whose rows are fetched in parts.
        Statement kept;
        ResultSet reading;
        int[] types;
        String[] names, labels;
        Live(Connection connection, java.util.concurrent.ExecutorService worker, String product) {
            this.connection = connection; this.worker = worker; this.product = product; told = telling(connection);
        }
        boolean automatic() { return maybe(connection::getAutoCommit, true); }
        boolean is(String name) { return product.startsWith(name); }
    }

    private static void say(String id, String tag, String... fields) {
        var line = new StringBuilder(LIVE).append('\t').append(id).append('\t').append(tag);
        for (String field : fields) {
            line.append('\t');
            if (field == null) line.append('-');
            else line.append(Base64.getEncoder().encodeToString(field.getBytes(StandardCharsets.UTF_8)));
        }
        synchronized (OUT) { WIRE.println(line); }
    }

    private static void say(String id, String tag, String first, String[] rest) {
        String[] all = new String[rest.length + 1];
        all[0] = first;
        System.arraycopy(rest, 0, all, 1, rest.length);
        say(id, tag, all);
    }

    private static String plain(String field) {
        return new String(Base64.getDecoder().decode(field), StandardCharsets.UTF_8);
    }

    private static void problem(String id, Throwable error) { problem(id, error, null); }

    private static void problem(String id, Throwable error, String more) {
        Throwable shown = error;
        while (!(shown instanceof SQLException) && shown.getCause() != null && shown.getCause() != shown) shown = shown.getCause();
        if (!(shown instanceof SQLException)) shown = error;
        var text = new StringBuilder(shown instanceof OutOfMemoryError ? FULL : shown.getMessage() == null ? shown.getClass().getSimpleName() : shown.getMessage());
        String state = null, code = "0";
        if (shown instanceof SQLException failed) {
            state = failed.getSQLState(); code = String.valueOf(failed.getErrorCode());
            int count = 0;
            for (SQLException next = failed.getNextException(); next != null && count < 5; next = next.getNextException(), count++)
                if (next.getMessage() != null && text.indexOf(next.getMessage()) < 0) text.append('\n').append(next.getMessage());
        }
        String all = text.length() > 16384 ? text.substring(0, 16384) : text.toString();
        say(id, "E", state, code, more == null ? all : all + '\n' + more);
    }

    private interface Reading<T> { T get() throws Exception; }
    private static <T> T maybe(Reading<T> reading, T otherwise) {
        try { return reading.get(); } catch (Exception | LinkageError ignored) { return otherwise; }
    }

    private static String answer(Connection connection, String question) throws SQLException {
        try (Statement statement = connection.createStatement(); ResultSet found = statement.executeQuery(question)) { return found.next() ? found.getString(1) : null; }
    }

    private static void order(Connection connection, String sql) throws SQLException {
        try (Statement statement = connection.createStatement()) { statement.execute(sql); }
    }

    /** How the driver itself tells of the transaction: those of PostgreSQL and MySQL know it from every answer of the server. Null for the others. */
    private static Reading<String> telling(Connection connection) {
        for (Class<?> type = connection.getClass(); type != null; type = type.getSuperclass()) for (Class<?> face : type.getInterfaces()) {
            Reading<String> found = maybe(() -> {
                var state = face.getMethod("getTransactionState");
                return () -> String.valueOf(state.invoke(connection));
            }, null);
            if (found == null) found = maybe(() -> {
                var session = face.getMethod("getSession");
                var server = session.getReturnType().getMethod("getServerSession");
                var begun = server.getReturnType().getMethod("inTransactionOnServer");
                return () -> (Boolean) begun.invoke(server.invoke(session.invoke(connection))) ? OPEN : IDLE;
            }, null);
            if (found != null) return found;
        }
        return null;
    }

    /** What the server says of the transaction, also of one that was begun by hand: IDLE, OPEN or FAILED. Null where it cannot be asked. */
    private static String transaction(Live live) {
        if (live.told != null) return maybe(live.told, null);
        Connection connection = live.connection;
        if (live.is("duckdb")) {
            // Outside auto-commit the question would begin one.
            if (!live.dirty && !live.automatic()) return IDLE;
            // Every transaction has a number, and a statement alone is one.
            try { return Objects.equals(answer(connection, "SELECT txid_current()"), answer(connection, "SELECT txid_current()")) ? OPEN : IDLE; }
            catch (SQLException refused) { return String.valueOf(refused.getMessage()).contains("transaction is aborted") ? FAILED : null; }
        }
        if (live.is("mariadb")) return switch (String.valueOf(maybe(() -> answer(connection, "SELECT @@in_transaction"), null))) { case "0" -> IDLE; case "1" -> OPEN; default -> null; };
        if (live.is("microsoft sql server")) return switch (String.valueOf(maybe(() -> answer(connection, "SELECT XACT_STATE()"), null))) { case "0" -> IDLE; case "1" -> OPEN; case "-1" -> FAILED; default -> null; };
        return null;
    }

    private interface Work { void run() throws Exception; }

    /** Asks or sets something for the program. Outside auto-commit that begins a transaction at some servers, which nobody would see and end. */
    private static void aside(Live live, Work work) throws Exception {
        boolean idle = !live.automatic() && !live.lent && live.reading == null;
        if (idle) {
            String transaction = transaction(live);
            // Where nobody can be asked, no statement of the user has begun one.
            idle = transaction == null ? !live.dirty : IDLE.equals(transaction);
        }
        try { work.run(); } finally { if (idle) maybe(() -> { live.connection.commit(); return true; }, false); }
    }

    private static SQLException broken() { return new SQLException(BROKEN, "25P02"); }

    /** Ends a transaction, also one that was begun by hand in auto-commit, of which the driver knows nothing. */
    private static void finish(Live live, boolean keep) throws SQLException {
        String transaction = transaction(live);
        // The servers answer such a COMMIT as if all were well.
        if (keep && FAILED.equals(transaction)) throw broken();
        if (!live.connection.getAutoCommit()) { if (keep) live.connection.commit(); else live.connection.rollback(); }
        else if (transaction != null && !IDLE.equals(transaction)) order(live.connection, keep ? "COMMIT" : "ROLLBACK");
        live.dirty = false;
    }

    // ROLLBACK TO a savepoint goes on with the transaction.
    private static final java.util.regex.Pattern PLACE = java.util.regex.Pattern.compile("\\bTO\\b", java.util.regex.Pattern.CASE_INSENSITIVE);

    /** The first word of a statement, behind its comments. */
    private static String verb(String sql) {
        int at = 0, size = sql.length();
        while (at < size) {
            if (Character.isWhitespace(sql.charAt(at))) { at++; continue; }
            boolean line = sql.startsWith("--", at);
            if (!line && !sql.startsWith("/*", at)) break;
            at = line ? sql.indexOf('\n', at) : sql.indexOf("*/", at + 2) + 1;
            if (at++ < 1) return "";
        }
        int end = at;
        while (end < size && Character.isLetter(sql.charAt(end))) end++;
        return sql.substring(at, end).toUpperCase(Locale.ROOT);
    }

    /** Whether something follows the first statement of a text, behind a semicolon outside quotes and comments. */
    private static boolean goesOn(String sql) {
        boolean next = false;
        for (int at = 0, size = sql.length(); at < size; at++) {
            char c = sql.charAt(at);
            if (Character.isWhitespace(c)) continue;
            boolean line = sql.startsWith("--", at);
            if (line || sql.startsWith("/*", at)) {
                int end = line ? sql.indexOf('\n', at) : sql.indexOf("*/", at + 2);
                if (end < 0) return false;
                at = line ? end : end + 1;
            } else if (c == ';') next = true;
            else if (next) return true;
            else if (c == '\'' || c == '"') {
                at = sql.indexOf(c, at + 1);
                if (at < 0) return false;
            }
        }
        return false;
    }

    // These say so with class 40 when they took a whole transaction back, after a deadlock for example, and their drivers do not tell of it. Firebird
    // has the class too, but takes back the statement alone.
    private static boolean isTakenBack(Live live, Throwable failed) {
        return failed instanceof SQLException told && String.valueOf(told.getSQLState()).startsWith("40") && (live.is("h2") || live.is("hsql") || live.is("apache derby"));
    }

    /**
     * Whether the connection ended during a request. A driver may go on saying that it is open: a server of HSQLDB ends the session of a cancelled
     * statement, and only a question shows it.
     */
    private static boolean ended(Live live, Throwable failed) {
        if (live.lost || failed == null && !live.stopped) return false;
        Thread stopping = live.stopping;
        // A cancel that is still on its way would hit the question.
        if (stopping != null) maybe(() -> { stopping.join(1000); return true; }, false);
        live.stopping = null;
        boolean isLinkError = failed instanceof SQLException told && String.valueOf(told.getSQLState()).startsWith("08");
        live.lost = maybe(live.connection::isClosed, false);
        if (!live.lost && (live.stopped || isLinkError)) {
            if (live.kept != null) leave(live);
            // Shorter than the time after which the program gives up on a cancelled statement. A driver that cannot tell says nothing against it.
            maybe(() -> { aside(live, () -> {
                live.lost = !live.connection.isValid(2);
                // The server of HSQLDB answers the cancelled statement first and ends the session after it, so a question may still come in between.
                if (!live.lost && live.stopped && live.is("hsql")) { Thread.sleep(200); live.lost = !live.connection.isValid(2); }
            }); return true; }, false);
        }
        return live.lost;
    }

    private static void state(Live live, String id) {
        Connection connection = live.connection;
        // Rows that are being fetched must not be disturbed, and the transaction that was lent to them is not the user's.
        boolean busy = live.lent || live.reading != null;
        boolean open = !live.lost && maybe(() -> !connection.isClosed(), false), auto = live.lent || live.automatic();
        String transaction = !open ? IDLE : busy ? null : transaction(live);
        // After a COMMIT or ROLLBACK by hand outside auto-commit the driver of DuckDB does not know that it has to begin the next transaction.
        if (live.dirty && !auto && IDLE.equals(transaction) && live.is("duckdb")) maybe(() -> { order(connection, "BEGIN TRANSACTION"); return true; }, false);
        if (transaction != null) live.dirty = !IDLE.equals(transaction);
        else if (auto) live.dirty = false;
        if (open && !busy && !FAILED.equals(transaction)) maybe(() -> { aside(live, () -> {
            live.isolation = maybe(connection::getTransactionIsolation, live.isolation);
            live.catalog = maybe(connection::getCatalog, live.catalog);
            live.schema = maybe(connection::getSchema, live.schema);
            live.refuses = guarded(live);
        }); return true; }, false);
        say(id, "S", Boolean.toString(open), Boolean.toString(auto), Boolean.toString(live.dirty), Boolean.toString(open && live.refuses), String.valueOf(live.isolation), live.catalog, live.schema);
    }

    /** Whether the engine refuses changes on this connection. Many drivers only repeat what they were told, so their word counts where it is the engine's. */
    private static boolean guarded(Live live) {
        return live.guarded || (live.is("h2") || live.is("hsql") || live.is("apache derby") || live.is("firebird") || live.is("duckdb")) && maybe(live.connection::isReadOnly, false);
    }

    /** Makes the connection refuse changes, or take them again, with the statement of the engine where it has one. guarded() says what came of it. */
    private static void guard(Live live, boolean on) throws SQLException {
        Connection connection = live.connection;
        live.guarded = false;
        try { connection.setReadOnly(on); }
        // Class 25: not in the middle of a transaction. Anything else means that this driver has no such mode.
        catch (SQLException | LinkageError refused) { if (refused instanceof SQLException told && String.valueOf(told.getSQLState()).startsWith("25")) throw refused; }
        if (live.is("postgresql")) {
            // The driver tells the server only at the BEGIN of a transaction, so in auto-commit nothing would be refused.
            order(connection, on ? "SET default_transaction_read_only = on" : "RESET default_transaction_read_only");
            live.guarded = on && "on".equals(answer(connection, "SHOW default_transaction_read_only"));
        } else if (live.is("mysql") || live.is("mariadb")) {
            order(connection, "SET SESSION TRANSACTION READ " + (on ? "ONLY" : "WRITE"));
            // The older servers of both have the older name.
            String said = maybe(() -> answer(connection, "SELECT @@session.transaction_read_only"), null);
            live.guarded = on && "1".equals(said != null ? said : maybe(() -> answer(connection, "SELECT @@session.tx_read_only"), null));
        } else if (live.is("sqlite")) {
            order(connection, "PRAGMA query_only = " + (on ? 1 : 0));
            live.guarded = on && "1".equals(answer(connection, "PRAGMA query_only"));
        }
    }

    private static String clipped(String value, int most) { return value != null && value.length() > most ? value.substring(0, most) : value; }

    private static boolean isBinary(int type) { return switch (type) { case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> true; default -> false; }; }

    /** How many characters a grid takes of a value. What is left of a number or a moment would look like another one, so the settings do not count for them. */
    private static int most(Live live, int type) {
        return switch (type) {
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> 2 * live.most + 2;
            case Types.BIT, Types.BOOLEAN, Types.TINYINT, Types.SMALLINT, Types.INTEGER, Types.BIGINT, Types.REAL, Types.FLOAT, Types.DOUBLE, Types.NUMERIC, Types.DECIMAL,
                Types.DATE, Types.TIME, Types.TIMESTAMP, Types.TIME_WITH_TIMEZONE, Types.TIMESTAMP_WITH_TIMEZONE, Types.ROWID -> Math.max(live.most, MOST);
            default -> live.most;
        };
    }

    // A little more than a grid takes, so that a value that is longer is told from one that just fits.
    private static String shown(Live live, ResultSet row, int at, int type, String typeName) throws Exception { return shown(live, row, at, type, typeName, most(live, type) + (isBinary(type) ? 2 : 1)); }

    /** The values of a row of a grid. Behind them stand how large those are of which it takes only the beginning, or -1 where the driver does not say it. */
    private record Cells(String[] values, long[] sizes) { }

    private static Cells cells(Live live, ResultSet row, int[] types, String[] names) throws Exception {
        String[] values = new String[types.length];
        long[] sizes = null;
        for (int i = 0; i < values.length; i++) {
            values[i] = shown(live, row, i + 1, types[i], names[i]);
            int most = most(live, types[i]), at = i + 1;
            if (values[i] == null || values[i].length() <= most && values[i] != UNREAD) continue;
            if (sizes == null) sizes = new long[values.length];
            sizes[i] = -1;
            if (values[i] == UNREAD) continue;
            values[i] = values[i].substring(0, most);
            // Some drivers read a value only once.
            sizes[i] = maybe(() -> switch (types[at - 1]) {
                // A driver without streams gave the whole value already, and some of them have no BLOB to ask.
                case Types.BLOB -> whole ? row.getBytes(at).length : row.getBlob(at).length();
                case Types.CLOB, Types.NCLOB -> row.getClob(at).length();
                case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY -> (long) row.getBytes(at).length;
                default -> (long) row.getString(at).length();
            }, -1L);
        }
        return new Cells(values, sizes);
    }

    /** Says a row of a grid, and behind it the places of the values of which it has only the beginning, or that could not be read, with their sizes. */
    private static void row(String id, Cells cells) {
        say(id, "R", cells.values());
        if (cells.sizes() == null) return;
        var cut = new StringBuilder();
        var sizes = new StringBuilder();
        for (int i = 0; i < cells.sizes().length; i++) {
            if (cells.sizes()[i] == 0) continue;
            cut.append(cut.isEmpty() ? "" : " ").append(i);
            sizes.append(sizes.isEmpty() ? "" : " ").append(cells.sizes()[i]);
        }
        say(id, "K", cut.toString(), sizes.toString());
    }

    private static String shown(Live live, ResultSet row, int at, int type, String typeName, int most) throws Exception {
        // H2 and HSQLDB call it bytes, but their text of it is the one a statement takes.
        if ("UUID".equalsIgnoreCase(typeName)) return row.getString(at);
        // The driver of DuckDB refuses to read 24:00:00 and an endless TIMESTAMP_S.
        if (live.is("duckdb")) try { if (dated(row, at, type, typeName) instanceof String text) return text; } catch (java.time.DateTimeException refused) { return UNREAD; }
        switch (type) {
            case UNSEEN -> { return row.getString(at) == null ? null : UNREAD; }
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> {
                boolean first = whole;
                try { return bytes(row, at, most, first); }
                catch (SQLException | LinkageError | UnsupportedOperationException refused) {
                    String other;
                    try { other = bytes(row, at, most, !first); } catch (SQLException | LinkageError | UnsupportedOperationException again) { throw refused; }
                    whole = !first;
                    return other;
                }
            }
            case Types.DECIMAL, Types.NUMERIC -> {
                String value = row.getString(at);
                if (value == null || value.length() > 100 || value.indexOf('E') < 0) return clipped(value, most);
                // 1E-10 is what Java writes. The digits are the same number, and every engine reads them.
                var number = maybe(() -> new java.math.BigDecimal(value), null);
                return number == null || Math.abs((long) number.scale()) > 1000 ? value : number.toPlainString();
            }
            case Types.TIME, Types.TIMESTAMP, Types.TIME_WITH_TIMEZONE, Types.TIMESTAMP_WITH_TIMEZONE -> {
                String value = row.getString(at);
                boolean isPlain = value == null || (type == Types.TIME || type == Types.TIMESTAMP) && value.length() > 7 && value.indexOf('T') < 0;
                return !isPlain && maybe(() -> row.getObject(at), null) instanceof java.time.temporal.TemporalAccessor moment && value.equals(moment.toString()) ? clock(moment, value) : clipped(value, most);
            }
            case Types.CLOB, Types.NCLOB, Types.LONGVARCHAR, Types.LONGNVARCHAR -> {
                try (Reader reader = row.getCharacterStream(at)) {
                    if (reader == null) return null;
                    char[] part = new char[8192];
                    var text = new StringBuilder();
                    for (int count; text.length() < most && (count = reader.read(part)) != -1;) text.append(part, 0, count);
                    return clipped(text.toString(), most);
                }
            }
            case Types.BOOLEAN, Types.BIT -> {
                if (type == Types.BOOLEAN || typeName != null && typeName.toLowerCase(Locale.ROOT).startsWith("bool")) {
                    boolean value = row.getBoolean(at);
                    return row.wasNull() ? null : Boolean.toString(value);
                }
                return clipped(row.getString(at), most);
            }
            default -> {
                try { return clipped(row.getString(at), most); }
                catch (SQLException | LinkageError refused) {
                    // A value that this driver has no way to read must not keep the others from being shown.
                    try { return clipped(written(row.getObject(at)), most); }
                    catch (SQLException | LinkageError again) { if (missing(refused) && missing(again)) return UNREAD; throw again; }
                }
            }
        }
    }

    /**
     * A day or a moment of DuckDB as the engine writes it. Its driver knows no infinity and gives the last number of the type for it, writes a plus before
     * a year of five digits, and leaves the era of a timestamp out. Null for the types that have none of this.
     */
    private static String dated(ResultSet row, int at, int type, String typeName) throws SQLException {
        Object value = switch (type) {
            case Types.DATE, Types.TIMESTAMP_WITH_TIMEZONE -> row.getObject(at);
            case Types.TIMESTAMP -> row.getObject(at, java.time.LocalDateTime.class);
            case Types.TIME -> { row.getObject(at); yield null; }
            default -> null;
        };
        if (value instanceof java.time.LocalDate day) return day.toEpochDay() == Integer.MAX_VALUE ? "infinity" : day.toEpochDay() == -Integer.MAX_VALUE ? "-infinity" : day(day);
        var zone = value instanceof java.time.OffsetDateTime own ? own.getOffset() : null;
        var moment = value instanceof java.time.OffsetDateTime own ? own.toLocalDateTime() : value instanceof java.time.LocalDateTime own ? own : null;
        if (moment == null) return null;
        String kind = String.valueOf(typeName);
        long unit = kind.endsWith("_MS") ? 1000 : kind.endsWith("_NS") ? 1000000000 : 1000000, from = moment.toEpochSecond(zone == null ? java.time.ZoneOffset.UTC : zone);
        for (long last : new long[] { Long.MAX_VALUE, -Long.MAX_VALUE })
            if (from == Math.floorDiv(last, unit) && moment.getNano() == Math.floorMod(last, unit) * (1000000000 / unit)) return last > 0 ? "infinity" : "-infinity";
        String fraction = String.format(Locale.ROOT, "%09d", moment.getNano()).replaceFirst("0+$", "");
        return day(moment.toLocalDate()) + String.format(Locale.ROOT, " %02d:%02d:%02d", moment.getHour(), moment.getMinute(), moment.getSecond())
            + (fraction.isEmpty() ? zone == null ? ".0" : "" : "." + fraction) + (zone == null ? "" : zone.getTotalSeconds() == 0 ? "+00:00" : zone.getId());
    }

    private static String day(java.time.LocalDate day) {
        int year = day.getYear();
        return String.format(Locale.ROOT, "%04d-%02d-%02d%s", year < 1 ? 1 - year : year, day.getMonthValue(), day.getDayOfMonth(), year < 1 ? " (BC)" : "");
    }

    // Not every driver has both ways to read bytes: that of DuckDB knows no stream. The way that worked is tried first from then on.
    private static volatile boolean whole;

    private static String bytes(ResultSet row, int at, int most, boolean whole) throws Exception {
        if (whole) {
            byte[] value = row.getBytes(at);
            return value == null ? null : "0x" + HexFormat.of().formatHex(value, 0, Math.min(value.length, most / 2));
        }
        try (var stream = row.getBinaryStream(at)) { return stream == null ? null : "0x" + HexFormat.of().formatHex(stream.readNBytes(most / 2)); }
    }

    private static boolean missing(Throwable refused) {
        return refused instanceof LinkageError || refused instanceof java.sql.SQLFeatureNotSupportedException || refused instanceof SQLException told && "0A000".equals(told.getSQLState());
    }

    // An array in the form of a list, since Java writes only its class and a number.
    private static String written(Object value) throws SQLException {
        if (value instanceof java.sql.Array array) value = array.getArray();
        if (value instanceof byte[] bytes) return "0x" + HexFormat.of().formatHex(bytes);
        if (value == null || !value.getClass().isArray()) return value == null ? null : String.valueOf(value);
        var text = new StringBuilder("[");
        for (int i = 0, size = java.lang.reflect.Array.getLength(value); i < size; i++) {
            String part = written(java.lang.reflect.Array.get(value, i));
            text.append(i == 0 ? "" : ", ").append(part == null ? "NULL" : part);
        }
        return text.append(']').toString();
    }

    // Some drivers give times as Java writes them: 2024-02-29T12:00Z, 12:00+09:00. SQL has a space for the T and always seconds, and Firebird reads
    // no more than four digits behind them.
    private static String clock(java.time.temporal.TemporalAccessor moment, String value) {
        boolean dated = moment.isSupported(java.time.temporal.ChronoField.YEAR);
        if (dated && (moment.get(java.time.temporal.ChronoField.YEAR) < 1 || moment.get(java.time.temporal.ChronoField.YEAR) > 9999)) return value;
        return new java.time.format.DateTimeFormatterBuilder().appendPattern(dated ? "uuuu-MM-dd HH:mm:ss" : "HH:mm:ss").appendFraction(java.time.temporal.ChronoField.NANO_OF_SECOND, 0, 9, true)
            .optionalStart().appendOffset("+HH:MM:ss", "+00:00").optionalEnd().toFormatter(Locale.ROOT).format(moment);
    }

    private static void heads(String id, ResultSetMetaData about, int[] types, String[] names) throws Exception {
        for (int i = 0; i < types.length; i++) {
            int at = i + 1;
            types[i] = about.getColumnType(at);
            names[i] = maybe(() -> about.getColumnTypeName(at), "");
            say(id, "C", about.getColumnLabel(at), String.valueOf(types[i]), names[i], String.valueOf(maybe(() -> about.isNullable(at), 2)),
                String.valueOf(maybe(() -> about.getPrecision(at), 0)), String.valueOf(maybe(() -> about.getScale(at), 0)),
                maybe(() -> about.getTableName(at), ""), maybe(() -> about.getSchemaName(at), ""), maybe(() -> about.getColumnName(at), ""));
        }
    }

    // The driver of Firebird gives no result at all when one of its columns is an array, which it cannot read. Asked again this way the engine gives
    // the other columns, and of an array only whether there is one.
    private static String around(ResultSetMetaData about, String sql, SQLException refused) throws SQLException {
        StringBuilder values = new StringBuilder(), names = new StringBuilder();
        boolean isArray = false;
        for (int i = 1, width = about.getColumnCount(); i <= width; i++) {
            isArray |= about.getColumnType(i) == Types.ARRAY;
            values.append(i == 1 ? "" : ", ").append(about.getColumnType(i) == Types.ARRAY ? "IIF(x.C" + i + " IS NULL, NULL, 1)" : "x.C" + i);
            names.append(i == 1 ? "C" : ", C").append(i);
        }
        if (!isArray) throw refused;
        return "SELECT " + values + " FROM (" + sql + "\n) x (" + names + ")";
    }

    private static void unseen(int[] types) { for (int i = 0; i < types.length; i++) if (types[i] == Types.ARRAY) types[i] = UNSEEN; }

    private static boolean hasArray(Live live, Throwable refused) { return live.is("firebird") && missing(refused); }

    private static void arrays(Live live, String id, String sql, SQLException refused, int skip, int maxRows, long maxBytes) throws Exception {
        try (PreparedStatement same = live.connection.prepareStatement(sql); Statement statement = live.connection.createStatement()) {
            if (skip >= 0) maybe(() -> { statement.setMaxRows(skip + maxRows + 1); return true; }, false);
            live.running = statement;
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            ResultSetMetaData about = same.getMetaData();
            try (ResultSet result = statement.executeQuery(around(about, sql, refused))) { rows(live, id, result, about, skip, maxRows, maxBytes); }
        }
    }

    /** The rows of a result. "other" describes its columns where they were asked around their arrays. */
    private static void rows(Live live, String id, ResultSet result, ResultSetMetaData other, int skip, int maxRows, long maxBytes) throws Exception {
        ResultSetMetaData about = other == null ? result.getMetaData() : other;
        int width = about.getColumnCount();
        int[] types = new int[width];
        String[] names = new String[width];
        heads(id, about, types, names);
        if (other != null) unseen(types);
        int count = 0;
        long bytes = 0;
        boolean more = false;
        if (skip < 0) {
            // The last rows: everything is read, and only the end is kept.
            java.util.ArrayDeque<Cells> kept = new java.util.ArrayDeque<>();
            for (; !live.stopped && result.next(); count++) {
                Cells cells = cells(live, result, types, names);
                kept.add(cells);
                bytes += size(cells);
                while (kept.size() > maxRows || kept.size() > 1 && bytes > maxBytes) bytes -= size(kept.remove());
            }
            // The rows that were read until then are not the last ones.
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            for (Cells cells : kept) row(id, cells);
            say(id, "Z", "false", String.valueOf(count - kept.size()));
            return;
        }
        while (!live.stopped && result.next()) {
            if (count++ < skip) continue;
            if (count - skip > maxRows || bytes > maxBytes) { more = true; break; }
            Cells cells = cells(live, result, types, names);
            bytes += size(cells);
            row(id, cells);
        }
        if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
        say(id, "Z", Boolean.toString(more));
    }

    // A statement that stays open while its rows are fetched in parts, so that a table of any size can be exported or copied.
    private static void cursor(Live live, String id, String sql) throws Exception {
        leave(live);
        Connection connection = live.connection;
        String begun = transaction(live);
        // PostgreSQL gives its rows in parts only inside a transaction. One that the user began by hand is not ours to end.
        live.lent = connection.getAutoCommit() && (begun == null || IDLE.equals(begun)) && maybe(() -> { connection.setAutoCommit(false); return true; }, false);
        Statement statement = connection.createStatement();
        live.kept = statement;
        maybe(() -> { statement.setEscapeProcessing(false); return true; }, false);
        // The driver of MySQL reads everything at once unless it is asked for single rows this way.
        boolean single = String.valueOf(maybe(() -> connection.getMetaData().getDriverName(), "")).startsWith("MySQL");
        maybe(() -> { statement.setFetchSize(single ? Integer.MIN_VALUE : 1000); return true; }, false);
        live.running = statement;
        PreparedStatement same = null;
        try {
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            if (!live.lent && !live.automatic()) live.dirty = true;
            ResultSetMetaData about;
            try { live.reading = statement.executeQuery(sql); about = live.reading.getMetaData(); }
            catch (SQLException refused) {
                if (!hasArray(live, refused)) throw refused;
                same = connection.prepareStatement(sql);
                about = same.getMetaData();
                live.reading = statement.executeQuery(around(about, sql, refused));
            }
            say(id, "X");
            live.types = new int[about.getColumnCount()];
            live.names = new String[live.types.length];
            live.labels = new String[live.types.length];
            heads(id, about, live.types, live.names);
            for (int i = 0; i < live.labels.length; i++) live.labels[i] = about.getColumnLabel(i + 1);
            if (same != null) unseen(live.types);
        } finally {
            live.running = null;
            if (same != null) same.close();
        }
    }

    private static void next(Live live, String id, int maxRows, long maxBytes) throws Exception {
        if (live.reading == null) throw new SQLException("The statement was closed.");
        long bytes = 0;
        live.running = live.kept;
        try {
            for (int count = 0; count < maxRows && bytes < maxBytes; count++) {
                if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
                if (!live.reading.next()) { leave(live); say(id, "Z", "false"); return; }
                String[] values = new String[live.types.length];
                for (int i = 0; i < values.length; i++) {
                    values[i] = shown(live, live.reading, i + 1, live.types[i], live.names[i], Integer.MAX_VALUE - 1);
                    // What is written to a file or another table must be the value itself.
                    if (values[i] == UNREAD) throw new SQLException("The driver cannot read the values of the column " + live.labels[i] + ". Leave it out of the query.", "0A000");
                    bytes += size(values[i]);
                }
                say(id, "R", values);
            }
        } finally { live.running = null; }
        say(id, "Z", "true");
    }

    private static void leave(Live live) {
        ResultSet reading = live.reading;
        Statement kept = live.kept;
        live.reading = null;
        live.kept = null;
        if (reading != null) maybe(() -> { reading.close(); return true; }, false);
        if (kept != null) maybe(() -> { kept.close(); return true; }, false);
        if (live.lent) maybe(() -> { live.connection.rollback(); live.connection.setAutoCommit(true); return true; }, false);
        live.lent = false;
    }

    /** The bytes that a value has on its way to the grid. */
    private static int size(String value) {
        if (value == null) return 4;
        int bytes = value.length();
        for (int at = 0; at < value.length(); at++) { char one = value.charAt(at); if (one > 0x7f) bytes += one > 0x7ff && !Character.isSurrogate(one) ? 2 : 1; }
        return bytes;
    }

    private static long size(Cells cells) {
        long size = 0;
        for (String value : cells.values()) size += CELL + (value == null ? 0 : size(value));
        return size;
    }

    private static void warnings(String id, java.sql.SQLWarning first) {
        int count = 0;
        for (java.sql.SQLWarning next = first; next != null && count < 200; next = next.getNextWarning(), count++)
            say(id, "W", next.getSQLState(), String.valueOf(next.getErrorCode()), clipped(String.valueOf(next.getMessage()), MOST));
    }

    // The statements that a transaction takes back at every engine.
    private static final java.util.Set<String> CHANGES = java.util.Set.of("INSERT", "UPDATE", "DELETE", "MERGE");

    private static void execute(Live live, String id, String sql, int skip, int maxRows, long maxBytes) throws Exception {
        Connection connection = live.connection;
        // A statement of HSQLDB that waits for another connection goes on after its cancel, until it can do its work. In a transaction of its own
        // that is kept only where nobody has cancelled it.
        if (!live.is("hsql") || !live.automatic() || !CHANGES.contains(verb(sql)) || goesOn(sql)) { perform(live, id, sql, skip, maxRows, maxBytes, false); return; }
        connection.setAutoCommit(false);
        try {
            perform(live, id, sql, skip, maxRows, maxBytes, true);
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            connection.commit();
        } catch (Throwable error) { maybe(() -> { connection.rollback(); return true; }, false); throw error; }
        // Nothing is open here, so this commits nothing.
        finally { maybe(() -> { connection.setAutoCommit(true); return true; }, false); }
    }

    /** "own" says that the transaction around the statement is not the user's. */
    private static void perform(Live live, String id, String sql, int skip, int maxRows, long maxBytes, boolean own) throws Exception {
        Connection connection = live.connection;
        maybe(() -> { connection.clearWarnings(); return true; }, false);
        try (Statement statement = connection.createStatement()) {
            // Braces and colons belong to the database, not to JDBC.
            maybe(() -> { statement.setEscapeProcessing(false); return true; }, false);
            if (skip >= 0) maybe(() -> { statement.setMaxRows(skip + maxRows + 1); return true; }, false);
            // The driver of MariaDB would hold the connection for its rows, and the one of MySQL takes no such number.
            if (live.fetch > 0 && !live.is("mariadb") && !live.is("mysql")) maybe(() -> { statement.setFetchSize(live.fetch); return true; }, false);
            live.running = statement;
            if (live.stopped) throw new SQLException("The statement was cancelled.", "57014");
            if (!own && !live.automatic()) live.dirty = true;
            String verb = verb(sql);
            if ((verb.equals("COMMIT") || verb.equals("END")) && FAILED.equals(transaction(live))) throw broken();
            boolean hasRows = statement.execute(sql);
            // A BEGIN by hand turns auto-commit off at H2. The end of a transaction by hand is seen by its words where nobody tells of it.
            // What stands behind it in the same text has begun the next one.
            if (!own && !live.automatic()) live.dirty = !(verb.equals("COMMIT") || verb.equals("ROLLBACK") && !PLACE.matcher(sql).find()) || goesOn(sql) || transaction(live) != null;
            say(id, "X");
            for (int turn = 0; turn < RESULTS; turn++) {
                if (hasRows) {
                    ResultSet opened;
                    try { opened = statement.getResultSet(); }
                    catch (SQLException refused) {
                        if (!hasArray(live, refused)) throw refused;
                        arrays(live, id, sql, refused, skip, maxRows, maxBytes);
                        break;
                    }
                    try (ResultSet result = opened) { if (result != null) rows(live, id, result, null, skip, maxRows, maxBytes); }
                } else {
                    long count = maybe(statement::getLargeUpdateCount, -2L);
                    if (count == -2) count = statement.getUpdateCount();
                    if (count == -1) break;
                    say(id, "U", String.valueOf(count));
                }
                try { hasRows = statement.getMoreResults(); }
                catch (java.sql.SQLFeatureNotSupportedException single) { break; }
            }
            warnings(id, maybe(statement::getWarnings, null));
        } finally {
            live.running = null;
            warnings(id, maybe(connection::getWarnings, null));
        }
    }

    private static void list(String id, ResultSet found, String column, String other) throws Exception {
        try (found) {
            for (int count = 0; count < 5000 && found.next(); count++) say(id, "N", found.getString(column), other == null ? null : maybe(() -> found.getString(other), null));
        }
    }

    // A driver that fetches ten rows at a time needs minutes for a large schema.
    private static ResultSet many(ResultSet found) {
        maybe(() -> { found.setFetchSize(1000); return true; }, false);
        return found;
    }

    // The tables of Database Explorer and of completion. A null schema means every schema.
    private static void tables(String id, Connection connection, String catalog, String schema, int limit) throws Exception {
        DatabaseMetaData about = connection.getMetaData();
        java.util.Set<String> kept = new HashSet<>();
        try (ResultSet found = about.getTableTypes()) {
            while (found.next()) {
                String type = found.getString(1);
                if (type != null && !type.contains("INDEX") && !type.contains("SEQUENCE") && !type.equals("TYPE")) kept.add(type.trim());
            }
        } catch (SQLException ignored) { }
        int count = 0;
        try (ResultSet found = many(about.getTables(catalog, schema == null || schema.isEmpty() ? schema : exactPattern(maybe(about::getSearchStringEscape, null), schema), "%", kept.isEmpty() ? null : kept.toArray(String[]::new)))) {
            while (found.next()) {
                if (++count > limit) break;
                say(id, "T", found.getString("TABLE_CAT"), found.getString("TABLE_SCHEM"), found.getString("TABLE_NAME"), found.getString("TABLE_TYPE"),
                    maybe(() -> found.getString("REMARKS"), null));
            }
        }
        say(id, "Z", Boolean.toString(count > limit));
    }

    private static void columns(String id, Connection connection, String catalog, String schema, String table, int limit) throws Exception {
        DatabaseMetaData about = connection.getMetaData();
        String escape = maybe(about::getSearchStringEscape, null);
        int count = 0;
        try (ResultSet found = many(about.getColumns(catalog, schema == null ? null : exactPattern(escape, schema), table == null ? "%" : exactPattern(escape, table), "%"))) {
            while (found.next()) {
                if (++count > limit) break;
                String home = found.getString("TABLE_CAT"), place = found.getString("TABLE_SCHEM"), owner = found.getString("TABLE_NAME"), name = found.getString("COLUMN_NAME"),
                    type = found.getString("DATA_TYPE"), typeName = found.getString("TYPE_NAME"), size = found.getString("COLUMN_SIZE"), digits = found.getString("DECIMAL_DIGITS");
                // Some drivers give the default as a stream, which the columns after it would close. One that cannot be read is told apart from none.
                String standard = null, unread = null;
                try { standard = found.getString("COLUMN_DEF"); } catch (Exception | LinkageError ignored) { unread = "1"; }
                say(id, "F", home, place, owner, name, type, typeName, size, digits, nullable(found), standard,
                    maybe(() -> found.getString("IS_AUTOINCREMENT"), null), maybe(() -> found.getString("IS_GENERATEDCOLUMN"), null), unread);
            }
        }
        say(id, "Z", Boolean.toString(count > limit));
    }

    // With no table those of a whole schema, each with the name of its table. Of the drivers we know only that of PostgreSQL gives them.
    private static void keys(String id, Connection connection, String catalog, String schema, String table) throws Exception {
        try (ResultSet found = connection.getMetaData().getPrimaryKeys(catalog, schema, table)) {
            for (int count = 0; count < (table == null ? 20000 : 100) && found.next(); count++) say(id, "N", found.getString("COLUMN_NAME"), table == null ? found.getString("TABLE_NAME") : null);
        }
    }

    // Foreign keys: "I" rows lead out of the table, "X" rows come from others that point at it.
    private static void links(String id, Connection connection, String catalog, String schema, String table, boolean incoming) throws Exception {
        DatabaseMetaData about = connection.getMetaData();
        try (ResultSet found = about.getImportedKeys(catalog, schema, table)) {
            for (int count = 0; count < 500 && found.next(); count++) say(id, "L", "I", found.getString("KEY_SEQ"), maybe(() -> found.getString("FK_NAME"), null),
                found.getString("PKTABLE_CAT"), found.getString("PKTABLE_SCHEM"), found.getString("PKTABLE_NAME"), found.getString("FKCOLUMN_NAME"), found.getString("PKCOLUMN_NAME"));
        }
        if (!incoming) return;
        try (ResultSet found = about.getExportedKeys(catalog, schema, table)) {
            for (int count = 0; count < 2000 && found.next(); count++) say(id, "L", "X", found.getString("KEY_SEQ"), maybe(() -> found.getString("FK_NAME"), null),
                found.getString("FKTABLE_CAT"), found.getString("FKTABLE_SCHEM"), found.getString("FKTABLE_NAME"), found.getString("PKCOLUMN_NAME"), found.getString("FKCOLUMN_NAME"));
        }
    }

    private static String present(String text) { return text.isEmpty() ? null : text; }

    // What Database Explorer reads: the same readers, rows and limits as in the one-shot worker.
    private static void report(String id, Connection connection, String[] fields) throws Exception {
        REPORT.set(id);
        try {
            DatabaseMetaData metadata = connection.getMetaData();
            switch (fields[0]) {
                case "catalog" -> catalog(connection, metadata, fields[1]);
                case "routines" -> emit("D", Boolean.toString(!routineDriver(metadata) || routines(metadata, present(fields[1]), present(fields[2]))));
                case "sequences" -> emit("D", Boolean.toString(!routineDriver(metadata) || sequences(metadata, present(fields[1]), present(fields[2]))));
                case "types" -> emit("D", Boolean.toString(!routineDriver(metadata) || userTypes(metadata, present(fields[1]), present(fields[2]))));
                case "describe", "describeView" -> describe(metadata, fields[1], fields[2], fields[3], fields[0].equals("describeView"));
                case "query" -> query(connection, metadata, fields[1], Integer.parseInt(fields[2]));
                default -> throw new SQLException("Unknown report");
            }
        } finally { REPORT.remove(); }
    }

    private static void act(Live live, String id, String operation, String[] fields) throws Exception {
        Connection connection = live.connection;
        switch (operation) {
            case "report" -> report(id, connection, fields);
            case "tables" -> tables(id, connection, present(fields[0]), present(fields[1]), Integer.parseInt(fields[2]));
            case "columns" -> columns(id, connection, present(fields[0]), present(fields[1]), present(fields[2]), Integer.parseInt(fields[3]));
            case "keys" -> keys(id, connection, present(fields[0]), present(fields[1]), present(fields[2]));
            case "links" -> links(id, connection, present(fields[0]), present(fields[1]), fields[2], "1".equals(fields[3]));
            case "run" -> { live.most = Integer.parseInt(fields[4]); live.fetch = Integer.parseInt(fields[5]); execute(live, id, fields[0], Integer.parseInt(fields[1]), Integer.parseInt(fields[2]), Long.parseLong(fields[3])); }
            case "cursor" -> cursor(live, id, fields[0]);
            case "next" -> next(live, id, Integer.parseInt(fields[0]), Long.parseLong(fields[1]));
            case "leave" -> leave(live);
            case "commit" -> finish(live, true);
            case "rollback" -> finish(live, false);
            case "autocommit" -> {
                // JDBC commits with this.
                if ("1".equals(fields[0]) && !connection.getAutoCommit() && FAILED.equals(transaction(live))) throw broken();
                connection.setAutoCommit("1".equals(fields[0]));
                live.dirty = false;
            }
            case "readonly" -> {
                guard(live, "1".equals(fields[0]));
                if ("1".equals(fields[0]) && !guarded(live)) throw new SQLException(OPEN_TO_CHANGES, "0A000");
            }
            case "isolation" -> connection.setTransactionIsolation(Integer.parseInt(fields[0]));
            case "schema" -> connection.setSchema(fields[0]);
            case "catalog" -> connection.setCatalog(fields[0]);
            case "schemas" -> list(id, connection.getMetaData().getSchemas(), "TABLE_SCHEM", "TABLE_CATALOG");
            case "catalogs" -> list(id, connection.getMetaData().getCatalogs(), "TABLE_CAT", null);
            case "state" -> { }
            default -> throw new SQLException("Unknown console request");
        }
    }

    private static Live connect(Driver driver, ClassLoader loader, String id, String[] fields) throws Exception {
        var properties = new Properties();
        if ("0".equals(fields[3])) {
            properties.setProperty("user", fields[1]);
            properties.setProperty("password", fields[2]);
        }
        Connection connection = connectTo(driver, fields[0], properties);
        if (connection == null) throw new SQLException("The driver does not accept this URL.", "08001");
        try {
            DatabaseMetaData about = connection.getMetaData();
            Live live = new Live(connection, thread(loader), String.valueOf(maybe(about::getDatabaseProductName, "")).toLowerCase(Locale.ROOT));
            // Where it cannot be kept the state says so, and the reads such a connection is for work all the same.
            if ("1".equals(fields[5])) maybe(() -> { guard(live, true); return true; }, false);
            // ClickHouse has no transactions and refuses to leave auto-commit.
            if ("0".equals(fields[4])) maybe(() -> { connection.setAutoCommit(false); return true; }, false);
            else if (!maybe(connection::getAutoCommit, true)) connection.setAutoCommit(true);
            say(id, "O", about.getDatabaseProductName(), about.getDatabaseProductVersion(), about.getDriverName(), about.getDriverVersion(),
                maybe(about::getIdentifierQuoteString, ""), Boolean.toString(maybe(about::supportsTransactions, true)), namesWithout(about));
            return live;
        } catch (Throwable error) { maybe(() -> { connection.close(); return true; }, false); throw error; }
    }

    private static java.util.concurrent.ExecutorService thread(ClassLoader loader) {
        return java.util.concurrent.Executors.newSingleThreadExecutor(task -> {
            var thread = new Thread(task, "console");
            thread.setDaemon(true);
            thread.setContextClassLoader(loader);
            return thread;
        });
    }

    // A console that goes away leaves nothing half done on the server.
    private static void end(Live live) {
        maybe(() -> { if (!live.connection.getAutoCommit()) live.connection.rollback(); return true; }, false);
        // With DB_CLOSE_DELAY the last connection does not close a database of H2, and what was committed a moment ago is in the memory of this process only.
        if (live.is("h2")) maybe(() -> { if (!live.connection.getMetaData().getURL().matches("jdbc:h2:(tcp|ssl|mem):.*")) order(live.connection, "CHECKPOINT SYNC"); return true; }, false);
        maybe(() -> { live.connection.close(); return true; }, false);
        live.worker.shutdown();
    }

    private static void stop(Live live) {
        live.stopped = true;
        Statement active = live.running;
        if (active == null) return;
        // A driver does not hear it before the statement is under way, so it is told again while that runs.
        Thread stopping = new Thread(() -> {
            for (int turn = 0; live.running == active && turn < 100; turn++) {
                if (Integer.bitCount(turn + 2) == 1) maybe(() -> { active.cancel(); return true; }, false);
                maybe(() -> { Thread.sleep(50); return true; }, false);
            }
        }, "stop");
        stopping.setDaemon(true);
        live.stopping = stopping;
        stopping.start();
    }

    public static void main(String[] args) {
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        var quiet = new PrintStream(OutputStream.nullOutputStream());
        System.setOut(quiet);
        System.setErr(quiet);
        var all = new java.util.concurrent.ConcurrentHashMap<String, Live>();
        try {
            if (!LIVE.equals(in.readLine())) throw new Exception("Protocol mismatch");
            String sha = input(in), className = input(in);
            int count = Integer.parseInt(input(in));
            if (count < 0 || count > 6) throw new Exception("Dependency count invalid");
            List<Path> artifacts = new ArrayList<>();
            Path jar = Path.of("driver.jar").toAbsolutePath();
            verifyJar(jar, sha);
            artifacts.add(jar);
            for (int i = 0; i < count; i++) {
                Path library = Path.of("library-" + i + ".jar").toAbsolutePath();
                verifyJar(library, input(in));
                artifacts.add(library);
            }
            var loader = new DriverLoader(artifacts);
            if (!loader.declaresDriver(className)) throw new SQLException("The driver class is not in the chosen JAR.");
            Thread.currentThread().setContextClassLoader(loader);
            Driver driver = Class.forName(className, false, loader).asSubclass(Driver.class).getConstructor().newInstance();
            say("0", "D");
            var opening = java.util.concurrent.Executors.newCachedThreadPool(task -> {
                var thread = new Thread(task, "connect");
                thread.setDaemon(true);
                thread.setContextClassLoader(loader);
                return thread;
            });
            for (String line; (line = in.readLine()) != null;) {
                String[] part = line.split("\t", -1);
                String id = part[0], operation = part[1], name = part[2];
                if ("bye".equals(operation)) break;
                String[] fields = new String[part.length - 3];
                for (int i = 0; i < fields.length; i++) fields[i] = plain(part[i + 3]);
                if ("open".equals(operation)) {
                    opening.submit(() -> {
                        try { Live live = connect(driver, loader, id, fields); all.put(name, live); state(live, id); }
                        catch (Throwable error) { problem(id, error); }
                        say(id, "D");
                    });
                    continue;
                }
                Live live = all.get(name);
                if ("cancel".equals(operation)) { if (live != null) stop(live); continue; }
                if (live == null) { problem(id, new SQLException("The connection is closed.", "08003")); say(id, "D"); continue; }
                if ("close".equals(operation)) { stop(live); all.remove(name); live.worker.submit(() -> { end(live); say(id, "D"); }); continue; }
                // Here and not at its beginning: a cancel may come before that.
                live.stopped = false;
                live.worker.submit(() -> {
                    Throwable failed = null;
                    try { if (WORK.contains(operation)) act(live, id, operation, fields); else aside(live, () -> act(live, id, operation, fields)); }
                    catch (Throwable error) { failed = error; }
                    boolean isEnded = ended(live, failed);
                    if (!isEnded && isTakenBack(live, failed)) { maybe(() -> { if (!live.automatic()) live.connection.rollback(); return true; }, false); live.dirty = false; }
                    if (failed != null) problem(id, failed, isEnded ? ENDED : null);
                    else if (isEnded) say(id, "W", "", "0", ENDED);
                    state(live, id);
                    say(id, "D");
                });
            }
            var close = new Thread(() -> { for (Live live : all.values()) { stop(live); end(live); } });
            close.start();
            close.join(3000);
            // An embedded Derby database is closed by its driver, not by the last connection.
            if (className.equals("org.apache.derby.jdbc.EmbeddedDriver"))
                maybe(() -> { driver.connect("jdbc:derby:;shutdown=true", new Properties()); return true; }, false);
        } catch (Throwable error) {
            problem("0", error);
            say("0", "D");
        }
        // H2 closes what is still open at the end of the process, which must not wait for a driver that takes long.
        var exit = new Thread(() -> System.exit(0));
        exit.setDaemon(true);
        exit.start();
        maybe(() -> { exit.join(2000); return true; }, false);
        Runtime.getRuntime().halt(0);
    }
}
`;
