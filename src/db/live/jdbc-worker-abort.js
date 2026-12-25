'use strict';

// All consoles and tables of a data source share one driver process, and not every engine stops a statement when it is asked to: Derby has no
// cancel, and a statement of HSQLDB that waits for the changes of another connection goes on waiting. Before the process is ended, the
// connection of such a statement is ended alone. The worker (jdbc-live-worker-source.js) gets the request for that here.
const worker = require('./jdbc-live-worker-source');

const ending = String.raw`    // The request a connection works at, and its thread.
    private record Busy(String id, Thread thread) { }
    private static final java.util.Map<Live, Busy> BUSY = new java.util.concurrent.ConcurrentHashMap<>();

    private static boolean works(Live live, String id) { Busy busy = BUSY.get(live); return busy != null && busy.id().equals(id); }

    private static void rests(Live live) {
        synchronized (live) { BUSY.remove(live); }
        // An interruption is for the statement alone.
        Thread.interrupted();
    }

    /** Ends the connection of a request that goes on although its statement was cancelled. The other connections are left alone. */
    private static void abort(Live live, String id, long afterMs) {
        var thread = new Thread(() -> maybe(() -> {
            Thread.sleep(afterMs);
            // Derby takes back the changes of a connection whose thread is interrupted and closes it. Other drivers must not be interrupted: H2 would
            // close the file of all connections.
            if (live.is("apache derby")) {
                synchronized (live) { if (works(live, id)) BUSY.get(live).thread().interrupt(); }
                for (int turn = 0; turn < 20 && works(live, id); turn++) Thread.sleep(50);
            }
            if (works(live, id)) live.connection.abort(Runnable::run);
            return true;
        }, false), "abort");
        thread.setDaemon(true);
        thread.start();
    }

`;

const places = [
  ['    private static void stop(Live live) {\n', (part) => ending + part],
  // Nobody waits for the statement of a connection that is closed.
  ['                if ("cancel".equals(operation)) {', part => `                if ("abort".equals(operation)) { if (live != null) abort(live, id, 0); continue; }
                if ("close".equals(operation) && live != null && BUSY.get(live) instanceof Busy busy) abort(live, busy.id(), 2000);
` + part],
  ['                    Throwable failed = null;\n', part => '                    BUSY.put(live, new Busy(id, Thread.currentThread()));\n' + part],
  ['                    boolean isEnded = ended(live, failed);\n', part => '                    rests(live);\n' + part]
];

module.exports = places.reduce((text, [part, change]) => {
  if (text.split(part).length !== 2) throw Error('The JDBC worker handles its requests in another way.');
  return text.replace(part, () => change(part));
}, worker);
