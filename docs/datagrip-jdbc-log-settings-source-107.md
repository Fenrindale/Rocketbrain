# DataGrip JDBC Log Settings source check

Reference: [DataGrip 2026.3, Report connection issues](https://www.jetbrains.com/help/datagrip/2026.3/reporting-connection-issues.html). The documented flow is data source context menu **Diagnostics > Show JDBC Log Settings…**, select **Enabled**, optionally set driver log level, extra path, or a support-provided `java.util.logging` configuration, confirm with **OK**, then attempt a connection.

| Flow | Rocketbrain source state |
| --- | --- |
| Data source context > Diagnostics > Show JDBC Log Settings… | Routed for saved Database Explorer and Connections profile nodes. |
| Input dialog | Central modal shows the four documented driver-log controls. They are disabled and explicitly marked unavailable. A separate checkbox can enable a connection-attempt summary for saved custom JDBC and approved PostgreSQL JDBC sources. |
| Cancel / OK | Cancel changes nothing. OK applies only the in-memory summary choice for the current source. A changed or removed source cannot accept the stale draft. |
| Connect again / result | The next JDBC connect attempt records outcome, completion time, duration, and a fixed error category. **View Last Attempt** opens a virtual, in-memory text document. It never includes a driver message, JDBC URL, user, or password. The summary is cleared when disabled or when the extension disposes. |
| Other database providers | The same menu opens a dialog that says driver logging is unavailable. It does not offer a working checkbox or create a log. |

This is **partial**, not JDBC driver logging. Driver log level, extra path, custom JUL configuration, raw driver messages, and file output remain absent. The current isolated JDBC worker has no safe driver-log channel; it ignores worker stderr and cleans its temporary files. No new driver logging handler or log file was added. Actual DataGrip and installed Rocketbrain UI parity has not been observed in this source-only pass because Windows input is pending unlock notification.

Verification: focused command/in-memory diagnostic tests, desktop workbench tests, source build, and publication audit. No live database or installed GUI claim is made here.
